package controller

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service/authz"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// billingAccountTestDB 起一个带审计表的空库，并按顺序建四个用户，自增 id 依次为：
// 1 operator（管理员，发起请求的人）、2 customer、3 peer-admin（管理员）、4 other。
// 不写死 id：PostgreSQL 显式插入 id 不推进序列，后面 CreateUser 会撞主键。
func billingAccountTestDB(t *testing.T) {
	t.Helper()
	costIntegrationDB(t)
	require.NoError(t, authz.Init(model.DB))
	require.NoError(t, model.MigrateAuditLogs())
	for i, user := range []model.User{
		{Username: "operator", Role: common.RoleAdminUser},
		{Username: "customer", Role: common.RoleCommonUser},
		{Username: "peer-admin", Role: common.RoleAdminUser},
		{Username: "other", Role: common.RoleCommonUser},
	} {
		user.DisplayName = user.Username
		user.Password = "password-123"
		user.Status = common.UserStatusEnabled
		user.AffCode = "aff-" + user.Username
		require.NoError(t, model.DB.Create(&user).Error)
		require.Equal(t, i+1, user.Id, "the test database must start empty")
	}
}

// serveBillingAccount 以用户 1 的身份、给定角色调用客户账户接口。
func serveBillingAccount(role int, method, target, body string) *httptest.ResponseRecorder {
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	engine.Use(func(c *gin.Context) {
		c.Set("id", 1)
		c.Set("role", role)
		c.Set("username", "operator")
	})
	group := engine.Group("/api/user")
	group.GET("/:id/billing_account", GetUserBillingAccount)
	group.PUT("/:id/billing_account", UpdateUserBillingAccount)
	group.POST("/:id/billing_account/payments", CreateUserBillingPayment)
	group.PUT("/:id/billing_account/payments/:payment_id", UpdateUserBillingPayment)
	group.DELETE("/:id/billing_account/payments/:payment_id", DeleteUserBillingPayment)
	group.POST("/", CreateUser)
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(method, target, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	engine.ServeHTTP(rec, req)
	return rec
}

func decodeBillingResponse[T any](t *testing.T, rec *httptest.ResponseRecorder) (bool, string, T) {
	t.Helper()
	var resp struct {
		Success bool   `json:"success"`
		Message string `json:"message"`
		Data    T      `json:"data"`
	}
	require.NoError(t, common.Unmarshal(rec.Body.Bytes(), &resp), rec.Body.String())
	return resp.Success, resp.Message, resp.Data
}

type billingAccountView struct {
	Account  *customerAccountDTO  `json:"account"`
	Payments []customerPaymentDTO `json:"payments"`
}

// 设置账户、新增/修改/删除收款都生效，并各写一条审计日志（含改前改后的金额）。
func TestBillingAccountLifecycleWritesAuditLogs(t *testing.T) {
	billingAccountTestDB(t)
	admin := common.RoleAdminUser

	ok, msg, account := decodeBillingResponse[customerAccountDTO](t, serveBillingAccount(admin, http.MethodPut,
		"/api/user/2/billing_account", `{"settlement_type":"credit","credit_limit":1000,"start_at":1700000000}`))
	require.True(t, ok, msg)
	assert.Equal(t, 1000.0, account.CreditLimitUSD)

	ok, msg, created := decodeBillingResponse[customerPaymentDTO](t, serveBillingAccount(admin, http.MethodPost,
		"/api/user/2/billing_account/payments", `{"amount":100,"paid_at":1700000100,"note":"wire"}`))
	require.True(t, ok, msg)
	require.NotZero(t, created.Id)

	ok, msg, _ = decodeBillingResponse[customerPaymentDTO](t, serveBillingAccount(admin, http.MethodPut,
		fmt.Sprintf("/api/user/2/billing_account/payments/%d", created.Id), `{"amount":120.5,"paid_at":1700000200,"note":"wire, corrected"}`))
	require.True(t, ok, msg)

	ok, msg, view := decodeBillingResponse[billingAccountView](t, serveBillingAccount(admin, http.MethodGet, "/api/user/2/billing_account", ``))
	require.True(t, ok, msg)
	require.NotNil(t, view.Account)
	assert.Equal(t, model.SettlementTypeCredit, view.Account.SettlementType)
	require.Len(t, view.Payments, 1)
	assert.Equal(t, 120.5, view.Payments[0].AmountUSD)
	assert.Equal(t, "wire, corrected", view.Payments[0].Note)
	assert.Equal(t, "operator", view.Payments[0].Operator)

	ok, msg, _ = decodeBillingResponse[any](t, serveBillingAccount(admin, http.MethodDelete,
		fmt.Sprintf("/api/user/2/billing_account/payments/%d", created.Id), ``))
	require.True(t, ok, msg)

	var audits []model.AuditLog
	require.NoError(t, model.LOG_DB.Order("id").Find(&audits).Error)
	actions := make([]string, 0, len(audits))
	for _, audit := range audits {
		actions = append(actions, audit.Action)
	}
	assert.Equal(t, []string{"customer_account.update", "customer_payment.create", "customer_payment.update", "customer_payment.delete"}, actions)
	assert.Equal(t, "Added a payment of 100 USD for customer", audits[1].Content)
	update := audits[2].Other.Op.Params
	// AuditFields stores deserialized values as json.RawMessage; marshal back to compare as JSON text.
	marshalParam := func(v any) string { b, _ := common.Marshal(v); return string(b) }
	assert.Equal(t, "100", marshalParam(update["before_amount"]))
	assert.Equal(t, "120.5", marshalParam(update["amount"]))
	assert.Equal(t, "2", marshalParam(update["target_user_id"]))
	assert.Equal(t, "120.5", marshalParam(audits[3].Other.Op.Params["amount"]))
}

// 金额边界、结算方式、日期和备注长度都在服务端校验；预付忽略传入的授信额度。
func TestBillingAccountValidatesInput(t *testing.T) {
	billingAccountTestDB(t)
	admin := common.RoleAdminUser

	for _, tc := range []struct {
		name, body, message string
	}{
		{"zero credit limit", `{"settlement_type":"credit","credit_limit":0,"start_at":1}`, msgCreditLimitRange},
		{"credit limit above the cap", `{"settlement_type":"credit","credit_limit":1000000000.5,"start_at":1}`, msgCreditLimitRange},
		{"unknown settlement type", `{"settlement_type":"barter","start_at":1}`, msgInvalidSettlementType},
		{"missing start date", `{"settlement_type":"prepaid"}`, "Billing start is required"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ok, msg, _ := decodeBillingResponse[any](t, serveBillingAccount(admin, http.MethodPut, "/api/user/2/billing_account", tc.body))
			assert.False(t, ok)
			assert.Equal(t, tc.message, msg)
		})
	}

	ok, msg, account := decodeBillingResponse[customerAccountDTO](t, serveBillingAccount(admin, http.MethodPut,
		"/api/user/2/billing_account", `{"settlement_type":"prepaid","credit_limit":500,"start_at":1}`))
	require.True(t, ok, msg)
	assert.Zero(t, account.CreditLimitUSD)

	for _, tc := range []struct {
		name, body, message string
	}{
		{"zero amount", `{"amount":0,"paid_at":1}`, "Payment amount must be greater than 0 and at most 1,000,000,000 USD"},
		{"amount below one micro dollar", `{"amount":0.0000001,"paid_at":1}`, "Payment amount must be greater than 0 and at most 1,000,000,000 USD"},
		{"amount above the cap", `{"amount":1000000001,"paid_at":1}`, "Payment amount must be greater than 0 and at most 1,000,000,000 USD"},
		{"missing payment date", `{"amount":1}`, "Payment date is required"},
		{"note too long", `{"amount":1,"paid_at":1,"note":"` + strings.Repeat("备", 256) + `"}`, "The note can be at most 255 characters"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ok, msg, _ := decodeBillingResponse[any](t, serveBillingAccount(admin, http.MethodPost, "/api/user/2/billing_account/payments", tc.body))
			assert.False(t, ok)
			assert.Equal(t, tc.message, msg)
		})
	}
}

// 不能管理同级或更高角色的用户；收款不属于路径里的用户时返回 404；没有账户不能录收款。
func TestBillingAccountChecksRoleAndOwnership(t *testing.T) {
	billingAccountTestDB(t)
	admin, root := common.RoleAdminUser, common.RoleRootUser

	ok, msg, _ := decodeBillingResponse[any](t, serveBillingAccount(admin, http.MethodGet, "/api/user/3/billing_account", ``))
	assert.False(t, ok)
	assert.Equal(t, "No permission to access users of same or higher level", msg)

	ok, msg, _ = decodeBillingResponse[any](t, serveBillingAccount(admin, http.MethodPost, "/api/user/2/billing_account/payments", `{"amount":1,"paid_at":1}`))
	assert.False(t, ok)
	assert.Equal(t, "Set up the customer account first", msg)

	ok, msg, _ = decodeBillingResponse[any](t, serveBillingAccount(root, http.MethodPut, "/api/user/2/billing_account", `{"settlement_type":"prepaid","start_at":1}`))
	require.True(t, ok, msg)
	ok, msg, created := decodeBillingResponse[customerPaymentDTO](t, serveBillingAccount(root, http.MethodPost, "/api/user/2/billing_account/payments", `{"amount":5,"paid_at":1}`))
	require.True(t, ok, msg)
	require.NotZero(t, created.Id)

	foreign := serveBillingAccount(root, http.MethodDelete, fmt.Sprintf("/api/user/4/billing_account/payments/%d", created.Id), ``)
	assert.Equal(t, http.StatusNotFound, foreign.Code)
	ok, msg, _ = decodeBillingResponse[any](t, foreign)
	assert.False(t, ok)
	assert.Equal(t, "Payment not found", msg)
	ok, _, view := decodeBillingResponse[billingAccountView](t, serveBillingAccount(root, http.MethodGet, "/api/user/2/billing_account", ``))
	require.True(t, ok)
	assert.Len(t, view.Payments, 1, "a payment must not be deleted through another user's path")
}

// 创建用户时带账户：授信写账户，预付写账户和第一笔收款（收款日期 = 起算时间 = 创建时间，备注「预付」）。
func TestCreateUserWithBillingAccount(t *testing.T) {
	billingAccountTestDB(t)
	root := common.RoleRootUser

	ok, msg, _ := decodeBillingResponse[any](t, serveBillingAccount(root, http.MethodPost, "/api/user/",
		`{"username":"credit-co","password":"password-123","role":1,"billing_account":{"settlement_type":"credit","credit_limit":2000}}`))
	require.True(t, ok, msg)
	var credit model.User
	require.NoError(t, model.DB.Where("username = ?", "credit-co").First(&credit).Error)
	account, err := model.GetCustomerAccount(credit.Id)
	require.NoError(t, err)
	require.NotNil(t, account)
	assert.Equal(t, model.SettlementTypeCredit, account.SettlementType)
	assert.EqualValues(t, 2_000_000_000, account.CreditLimitMicroUSD)
	payments, err := model.ListCustomerPayments(credit.Id, 0)
	require.NoError(t, err)
	assert.Empty(t, payments)

	ok, msg, _ = decodeBillingResponse[any](t, serveBillingAccount(root, http.MethodPost, "/api/user/",
		`{"username":"prepaid-co","password":"password-123","role":1,"billing_account":{"settlement_type":"prepaid","prepaid_amount":500}}`))
	require.True(t, ok, msg)
	var prepaid model.User
	require.NoError(t, model.DB.Where("username = ?", "prepaid-co").First(&prepaid).Error)
	account, err = model.GetCustomerAccount(prepaid.Id)
	require.NoError(t, err)
	require.NotNil(t, account)
	assert.Zero(t, account.CreditLimitMicroUSD)
	payments, err = model.ListCustomerPayments(prepaid.Id, 0)
	require.NoError(t, err)
	require.Len(t, payments, 1)
	assert.EqualValues(t, 500_000_000, payments[0].AmountMicroUSD)
	assert.Equal(t, account.StartAt, payments[0].PaidAt)
	assert.Equal(t, "预付", payments[0].Note)
	assert.Equal(t, 1, payments[0].CreatedBy)

	var actions []string
	require.NoError(t, model.LOG_DB.Model(&model.AuditLog{}).Order("id").Pluck("action", &actions).Error)
	assert.Equal(t, []string{"user.create", "customer_account.update", "user.create", "customer_account.update", "customer_payment.create"}, actions)
}

// 账户填错时不创建用户；写首笔收款失败时，用户、账户一起回滚。
func TestCreateUserWithBillingAccountIsAtomic(t *testing.T) {
	billingAccountTestDB(t)
	root := common.RoleRootUser

	for _, tc := range []struct {
		name, account, message string
	}{
		{"credit without a limit", `{"settlement_type":"credit"}`, msgCreditLimitRange},
		{"prepaid without an amount", `{"settlement_type":"prepaid"}`, "Prepaid amount must be greater than 0 and at most 1,000,000,000 USD"},
		{"unknown settlement type", `{"settlement_type":"barter"}`, msgInvalidSettlementType},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ok, msg, _ := decodeBillingResponse[any](t, serveBillingAccount(root, http.MethodPost, "/api/user/",
				`{"username":"rejected-co","password":"password-123","role":1,"billing_account":`+tc.account+`}`))
			assert.False(t, ok)
			assert.Equal(t, tc.message, msg)
			exists, err := model.CheckUserExistOrDeleted("rejected-co", "")
			require.NoError(t, err)
			assert.False(t, exists)
		})
	}

	require.NoError(t, model.DB.Migrator().DropTable(&model.CustomerPayment{}))
	ok, _, _ := decodeBillingResponse[any](t, serveBillingAccount(root, http.MethodPost, "/api/user/",
		`{"username":"rollback-co","password":"password-123","role":1,"billing_account":{"settlement_type":"prepaid","prepaid_amount":10}}`))
	assert.False(t, ok)
	exists, err := model.CheckUserExistOrDeleted("rollback-co", "")
	require.NoError(t, err)
	assert.False(t, exists, "the user must be rolled back with the failed payment")
	var accounts int64
	require.NoError(t, model.DB.Model(&model.CustomerAccount{}).Count(&accounts).Error)
	assert.Zero(t, accounts)
}
