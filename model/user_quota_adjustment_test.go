package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func resetQuotaAdjustmentTables(t *testing.T) {
	t.Helper()
	require.NoError(t, DB.Exec("DELETE FROM customer_payments").Error)
	require.NoError(t, DB.Exec("DELETE FROM customer_accounts").Error)
	require.NoError(t, DB.Exec("DELETE FROM users").Error)
	t.Cleanup(func() {
		DB.Exec("DELETE FROM customer_payments")
		DB.Exec("DELETE FROM customer_accounts")
		DB.Exec("DELETE FROM users")
	})
}

func newQuotaAdjustmentUser(t *testing.T, name string, quota int) User {
	t.Helper()
	user := User{Username: name, Role: common.RoleCommonUser, Quota: quota, AffCode: name + "-aff"}
	require.NoError(t, DB.Create(&user).Error)
	return user
}

// 授信：把本次增加的额度记为账户的授信额度，没有账户时按授信新建。
func TestAdjustUserQuotaCreditCreatesAccountAndRaisesLimit(t *testing.T) {
	resetQuotaAdjustmentTables(t)
	user := newQuotaAdjustmentUser(t, "quota-credit", 0)
	value := int(common.QuotaPerUnit * 100) // $100

	adjustment, err := AdjustUserQuota(user.Id, 9999, common.RoleRootUser, "add", value, SettlementTypeCredit)
	require.NoError(t, err)
	assert.Equal(t, SettlementTypeCredit, adjustment.BillingType)
	assert.EqualValues(t, USDToMicroUSD(100), adjustment.CreditLimitMicroUSD)

	account, err := GetCustomerAccount(user.Id)
	require.NoError(t, err)
	require.NotNil(t, account)
	assert.Equal(t, SettlementTypeCredit, account.SettlementType)
	assert.EqualValues(t, USDToMicroUSD(100), account.CreditLimitMicroUSD)
	assert.Positive(t, account.StartAt)

	// 再加一次应累加到已有的授信额度上，不新建账户。
	_, err = AdjustUserQuota(user.Id, 9999, common.RoleRootUser, "add", value, SettlementTypeCredit)
	require.NoError(t, err)
	account, err = GetCustomerAccount(user.Id)
	require.NoError(t, err)
	assert.EqualValues(t, USDToMicroUSD(200), account.CreditLimitMicroUSD)
	var count int64
	require.NoError(t, DB.Model(&CustomerAccount{}).Where("user_id = ?", user.Id).Count(&count).Error)
	assert.EqualValues(t, 1, count)
}

// 已付：把本次增加的额度记成一笔收款；已有授信账户保持授信方式与额度不变。
func TestAdjustUserQuotaPaidRecordsPayment(t *testing.T) {
	resetQuotaAdjustmentTables(t)
	user := newQuotaAdjustmentUser(t, "quota-paid", 0)
	value := int(common.QuotaPerUnit * 50) // $50

	adjustment, err := AdjustUserQuota(user.Id, 8888, common.RoleRootUser, "add", value, "paid")
	require.NoError(t, err)
	assert.Equal(t, "paid", adjustment.BillingType)
	assert.Positive(t, adjustment.PaymentID)
	assert.EqualValues(t, USDToMicroUSD(50), adjustment.PaymentAmountMicroUSD)

	account, err := GetCustomerAccount(user.Id)
	require.NoError(t, err)
	require.NotNil(t, account)
	assert.Equal(t, SettlementTypePrepaid, account.SettlementType)
	payments, err := ListCustomerPayments(user.Id, 0)
	require.NoError(t, err)
	require.Len(t, payments, 1)
	assert.EqualValues(t, USDToMicroUSD(50), payments[0].AmountMicroUSD)
	assert.Equal(t, 8888, payments[0].CreatedBy)
	assert.Equal(t, "调整额度", payments[0].Note)

	// 授信账户上记一笔已付：结算方式仍是授信，授信额度不被改动。
	creditUser := newQuotaAdjustmentUser(t, "quota-paid-on-credit", 0)
	credit := CustomerAccount{UserId: creditUser.Id, SettlementType: SettlementTypeCredit, CreditLimitMicroUSD: USDToMicroUSD(500)}
	require.NoError(t, SaveCustomerAccount(DB, &credit))
	_, err = AdjustUserQuota(creditUser.Id, 8888, common.RoleRootUser, "add", value, "paid")
	require.NoError(t, err)
	saved, err := GetCustomerAccount(creditUser.Id)
	require.NoError(t, err)
	assert.Equal(t, SettlementTypeCredit, saved.SettlementType)
	assert.EqualValues(t, USDToMicroUSD(500), saved.CreditLimitMicroUSD)
	sums, err := SumCustomerPayments([]int{creditUser.Id}, common.GetTimestamp()+1)
	require.NoError(t, err)
	assert.EqualValues(t, USDToMicroUSD(50), sums[creditUser.Id])
}

// 计入口径只允许随「增加」使用，取值只能是 credit / paid；不传时不动账户。
func TestAdjustUserQuotaRejectsInvalidBillingType(t *testing.T) {
	resetQuotaAdjustmentTables(t)
	user := newQuotaAdjustmentUser(t, "quota-invalid", 1000)

	for _, tc := range []struct {
		name        string
		mode        string
		value       int
		billingType string
	}{
		{"unknown_type", "add", 500, "unknown"},
		{"credit_on_subtract", "subtract", 500, SettlementTypeCredit},
		{"paid_on_override", "override", 500, "paid"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			_, err := AdjustUserQuota(user.Id, 9999, common.RoleRootUser, tc.mode, tc.value, tc.billingType)
			require.ErrorIs(t, err, ErrInvalidUserQuotaAdjustment)
		})
	}
	require.NoError(t, DB.First(&user, user.Id).Error)
	assert.Equal(t, 1000, user.Quota)
	account, err := GetCustomerAccount(user.Id)
	require.NoError(t, err)
	assert.Nil(t, account)

	// 不传计入口径：只加额度，不建账户。
	_, err = AdjustUserQuota(user.Id, 9999, common.RoleRootUser, "add", 500, "")
	require.NoError(t, err)
	require.NoError(t, DB.First(&user, user.Id).Error)
	assert.Equal(t, 1500, user.Quota)
	account, err = GetCustomerAccount(user.Id)
	require.NoError(t, err)
	assert.Nil(t, account)
}
