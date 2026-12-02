package controller

import (
	"errors"
	"math"
	"net/http"
	"strconv"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	hostdto "github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
)

const (
	msgInvalidSettlementType = "Invalid settlement type"
	msgCreditLimitRange      = "Credit limit must be greater than 0 and at most 1,000,000,000 USD"
	msgPaymentAmountRange    = "Payment amount must be greater than 0 and at most 1,000,000,000 USD"
)

const customerPaymentNoteMaxLength = 255

// customerAccountDTO 客户账户；金额以美元收发，库里存微美元。
type customerAccountDTO struct {
	UserId         int     `json:"user_id"`
	SettlementType string  `json:"settlement_type"`
	CreditLimitUSD float64 `json:"credit_limit_usd"`
	StartAt        int64   `json:"start_at"`
	UpdatedAt      int64   `json:"updated_at"`
}

// customerPaymentDTO 一笔收款。客户本人只看得到日期和金额，其余字段留空不输出。
type customerPaymentDTO struct {
	Id        int     `json:"id,omitempty"`
	AmountUSD float64 `json:"amount_usd"`
	PaidAt    int64   `json:"paid_at"`
	Note      string  `json:"note,omitempty"`
	Operator  string  `json:"operator,omitempty"`
	UpdatedAt int64   `json:"updated_at,omitempty"`
}

type customerAccountRequest struct {
	SettlementType string  `json:"settlement_type"`
	CreditLimit    float64 `json:"credit_limit"`
	StartAt        int64   `json:"start_at"`
}

type customerPaymentRequest struct {
	Amount float64 `json:"amount"`
	PaidAt int64   `json:"paid_at"`
	Note   string  `json:"note"`
}

func newCustomerAccountDTO(account *model.CustomerAccount) *customerAccountDTO {
	if account == nil {
		return nil
	}
	return &customerAccountDTO{
		UserId:         account.UserId,
		SettlementType: account.SettlementType,
		CreditLimitUSD: model.MicroUSDToUSD(account.CreditLimitMicroUSD),
		StartAt:        account.StartAt,
		UpdatedAt:      account.UpdatedAt,
	}
}

// customerAmountValid 授信额度与收款金额：有限、换算后至少 1 微美元、不超过 MaxCustomerAmountUSD。
func customerAmountValid(usd float64) bool {
	if math.IsNaN(usd) || math.IsInf(usd, 0) || usd > model.MaxCustomerAmountUSD {
		return false
	}
	return model.USDToMicroUSD(usd) > 0
}

// customerPaymentDTOs 列出收款日期 ≤ until（0 为不限）的收款，按收款日期倒序；
// withDetail=false（客户本人）时只给日期和金额。
func customerPaymentDTOs(userId int, until int64, withDetail bool) ([]customerPaymentDTO, error) {
	payments, err := model.ListCustomerPayments(userId, until)
	if err != nil {
		return nil, err
	}
	operators := map[int]model.CustomerName{}
	if withDetail {
		ids := make([]int, 0, len(payments))
		for _, payment := range payments {
			ids = append(ids, payment.UpdatedBy)
		}
		if operators, err = model.GetCustomerNames(ids); err != nil {
			return nil, err
		}
	}
	out := make([]customerPaymentDTO, 0, len(payments))
	for _, payment := range payments {
		dto := customerPaymentDTO{AmountUSD: model.MicroUSDToUSD(payment.AmountMicroUSD), PaidAt: payment.PaidAt}
		if withDetail {
			dto.Id = payment.Id
			dto.Note = payment.Note
			dto.Operator = operators[payment.UpdatedBy].Username
			dto.UpdatedAt = payment.UpdatedAt
		}
		out = append(out, dto)
	}
	return out, nil
}

// loadManagedCustomer 解析路径里的用户 id，并确认操作者可以管理该用户（不能管理同级或更高角色）。
func loadManagedCustomer(c *gin.Context) (*model.User, bool) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		common.ApiErrorT(c, "Invalid user ID")
		return nil, false
	}
	user, err := model.GetUserById(id, false)
	if err != nil {
		common.ApiError(c, err)
		return nil, false
	}
	if !canManageTargetRole(c.GetInt("role"), user.Role) {
		common.ApiErrorT(c, "No permission to access users of same or higher level")
		return nil, false
	}
	return user, true
}

// loadCustomerPayment 读取路径里属于该用户的收款；不存在或属于别人时返回 404。
func loadCustomerPayment(c *gin.Context, userId int) (*model.CustomerPayment, bool) {
	paymentId, err := strconv.Atoi(c.Param("payment_id"))
	if err != nil || paymentId <= 0 {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Payment not found"))
		return nil, false
	}
	payment, err := model.GetCustomerPayment(userId, paymentId)
	if errors.Is(err, model.ErrCustomerPaymentNotFound) {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Payment not found"))
		return nil, false
	}
	if err != nil {
		common.ApiError(c, err)
		return nil, false
	}
	return payment, true
}

// parseCustomerPaymentRequest 读取并校验收款请求：金额、收款日期、备注长度。
func parseCustomerPaymentRequest(c *gin.Context) (customerPaymentRequest, bool) {
	var req customerPaymentRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorI18n(c, i18n.MsgInvalidParams)
		return req, false
	}
	if !customerAmountValid(req.Amount) {
		common.ApiErrorT(c, msgPaymentAmountRange)
		return req, false
	}
	if req.PaidAt <= 0 {
		common.ApiErrorT(c, "Payment date is required")
		return req, false
	}
	if utf8.RuneCountInString(req.Note) > customerPaymentNoteMaxLength {
		common.ApiErrorT(c, "The note can be at most 255 characters")
		return req, false
	}
	return req, true
}

// GetUserBillingAccount 返回客户账户（未设置时为 null）和全部收款（按收款日期倒序）。
func GetUserBillingAccount(c *gin.Context) {
	user, ok := loadManagedCustomer(c)
	if !ok {
		return
	}
	account, err := model.GetCustomerAccount(user.Id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	payments, err := customerPaymentDTOs(user.Id, 0, true)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"account": newCustomerAccountDTO(account), "payments": payments})
}

// UpdateUserBillingAccount 设置或修改客户账户；可在授信与预付之间切换，预付的授信额度为 0。
func UpdateUserBillingAccount(c *gin.Context) {
	user, ok := loadManagedCustomer(c)
	if !ok {
		return
	}
	var req customerAccountRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorI18n(c, i18n.MsgInvalidParams)
		return
	}
	account := model.CustomerAccount{UserId: user.Id, SettlementType: req.SettlementType, StartAt: req.StartAt}
	switch req.SettlementType {
	case model.SettlementTypeCredit:
		if !customerAmountValid(req.CreditLimit) {
			common.ApiErrorT(c, msgCreditLimitRange)
			return
		}
		account.CreditLimitMicroUSD = model.USDToMicroUSD(req.CreditLimit)
	case model.SettlementTypePrepaid:
	default:
		common.ApiErrorT(c, msgInvalidSettlementType)
		return
	}
	if req.StartAt <= 0 {
		common.ApiErrorT(c, "Billing start is required")
		return
	}
	before, err := model.GetCustomerAccount(user.Id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if err := model.SaveCustomerAccount(model.DB, &account); err != nil {
		common.ApiError(c, err)
		return
	}
	params := map[string]any{
		"username":        user.Username,
		"settlement_type": account.SettlementType,
		"credit_limit":    model.MicroUSDToUSD(account.CreditLimitMicroUSD),
		"start_at":        account.StartAt,
	}
	if before != nil {
		params["before_settlement_type"] = before.SettlementType
		params["before_credit_limit"] = model.MicroUSDToUSD(before.CreditLimitMicroUSD)
		params["before_start_at"] = before.StartAt
	}
	recordManageAuditFor(c, user.Id, "customer_account.update", params)
	common.ApiSuccess(c, newCustomerAccountDTO(&account))
}

// CreateUserBillingPayment 给已设置账户的客户新增一笔收款。
func CreateUserBillingPayment(c *gin.Context) {
	user, ok := loadManagedCustomer(c)
	if !ok {
		return
	}
	req, ok := parseCustomerPaymentRequest(c)
	if !ok {
		return
	}
	account, err := model.GetCustomerAccount(user.Id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if account == nil {
		common.ApiErrorT(c, "Set up the customer account first")
		return
	}
	operatorId := c.GetInt("id")
	payment := model.CustomerPayment{
		UserId:         user.Id,
		AmountMicroUSD: model.USDToMicroUSD(req.Amount),
		PaidAt:         req.PaidAt,
		Note:           req.Note,
		CreatedBy:      operatorId,
		UpdatedBy:      operatorId,
	}
	if err := model.CreateCustomerPayment(model.DB, &payment); err != nil {
		common.ApiError(c, err)
		return
	}
	amount := model.MicroUSDToUSD(payment.AmountMicroUSD)
	recordManageAuditFor(c, user.Id, "customer_payment.create", map[string]any{
		"username":   user.Username,
		"payment_id": payment.Id,
		"amount":     amount,
		"paid_at":    payment.PaidAt,
		"note":       payment.Note,
	})
	common.ApiSuccess(c, customerPaymentDTO{
		Id: payment.Id, AmountUSD: amount, PaidAt: payment.PaidAt, Note: payment.Note,
		Operator: c.GetString("username"), UpdatedAt: payment.UpdatedAt,
	})
}

// UpdateUserBillingPayment 修改收款的日期、金额和备注。
func UpdateUserBillingPayment(c *gin.Context) {
	user, ok := loadManagedCustomer(c)
	if !ok {
		return
	}
	before, ok := loadCustomerPayment(c, user.Id)
	if !ok {
		return
	}
	req, ok := parseCustomerPaymentRequest(c)
	if !ok {
		return
	}
	after := *before
	after.AmountMicroUSD = model.USDToMicroUSD(req.Amount)
	after.PaidAt = req.PaidAt
	after.Note = req.Note
	after.UpdatedBy = c.GetInt("id")
	if err := model.UpdateCustomerPayment(&after); err != nil {
		common.ApiError(c, err)
		return
	}
	amount := model.MicroUSDToUSD(after.AmountMicroUSD)
	recordManageAuditFor(c, user.Id, "customer_payment.update", map[string]any{
		"username":       user.Username,
		"payment_id":     after.Id,
		"before_amount":  model.MicroUSDToUSD(before.AmountMicroUSD),
		"before_paid_at": before.PaidAt,
		"before_note":    before.Note,
		"amount":         amount,
		"paid_at":        after.PaidAt,
		"note":           after.Note,
	})
	common.ApiSuccess(c, customerPaymentDTO{
		Id: after.Id, AmountUSD: amount, PaidAt: after.PaidAt, Note: after.Note,
		Operator: c.GetString("username"), UpdatedAt: after.UpdatedAt,
	})
}

// DeleteUserBillingPayment 硬删除一笔收款，删除前的内容记在审计日志里。
func DeleteUserBillingPayment(c *gin.Context) {
	user, ok := loadManagedCustomer(c)
	if !ok {
		return
	}
	payment, ok := loadCustomerPayment(c, user.Id)
	if !ok {
		return
	}
	if err := model.DeleteCustomerPayment(user.Id, payment.Id); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAuditFor(c, user.Id, "customer_payment.delete", map[string]any{
		"username":   user.Username,
		"payment_id": payment.Id,
		"amount":     model.MicroUSDToUSD(payment.AmountMicroUSD),
		"paid_at":    payment.PaidAt,
		"note":       payment.Note,
	})
	common.ApiSuccess(c, nil)
}

// customerAccountForNewUser 校验创建用户时填的客户账户，起算时间为创建时间；不填返回 nil。
// 预付金额保存为第一笔收款。第三个返回值非空时是前端可翻译的错误文案。
func customerAccountForNewUser(req *hostdto.CreateUserBillingAccount, now int64, operatorId int) (*model.CustomerAccount, *model.CustomerPayment, string) {
	if req == nil {
		return nil, nil, ""
	}
	account := &model.CustomerAccount{SettlementType: req.SettlementType, StartAt: now}
	switch req.SettlementType {
	case model.SettlementTypeCredit:
		if !customerAmountValid(req.CreditLimit) {
			return nil, nil, msgCreditLimitRange
		}
		account.CreditLimitMicroUSD = model.USDToMicroUSD(req.CreditLimit)
		return account, nil, ""
	case model.SettlementTypePrepaid:
		if !customerAmountValid(req.PrepaidAmount) {
			return nil, nil, "Prepaid amount must be greater than 0 and at most 1,000,000,000 USD"
		}
		payment := &model.CustomerPayment{
			AmountMicroUSD: model.USDToMicroUSD(req.PrepaidAmount),
			PaidAt:         now,
			Note:           "预付",
			CreatedBy:      operatorId,
			UpdatedBy:      operatorId,
		}
		return account, payment, ""
	default:
		return nil, nil, msgInvalidSettlementType
	}
}
