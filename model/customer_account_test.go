package model

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func resetCustomerAccountTables(t *testing.T) {
	t.Helper()
	require.NoError(t, DB.Exec("DELETE FROM customer_payments").Error)
	require.NoError(t, DB.Exec("DELETE FROM customer_accounts").Error)
	t.Cleanup(func() {
		DB.Exec("DELETE FROM customer_payments")
		DB.Exec("DELETE FROM customer_accounts")
	})
}

// 金额按微美元四舍五入：1.005 的二进制值略小于 1.005，截断会少记 1 微美元。
func TestUSDToMicroUSDRoundsToTheMicroDollar(t *testing.T) {
	assert.EqualValues(t, 1_005_000, USDToMicroUSD(1.005))
	assert.EqualValues(t, 1_000_000_000_000_000, USDToMicroUSD(MaxCustomerAmountUSD))
	assert.InDelta(t, 50.5, MicroUSDToUSD(50_500_000), 1e-12)
}

// 每个用户最多一行账户：再次保存是修改（可在授信与预付间切换），不是新增。
func TestSaveCustomerAccountKeepsOneRowPerUser(t *testing.T) {
	resetCustomerAccountTables(t)

	account := CustomerAccount{UserId: 7, SettlementType: SettlementTypeCredit, CreditLimitMicroUSD: USDToMicroUSD(1000), StartAt: 100}
	require.NoError(t, SaveCustomerAccount(DB, &account))
	switched := CustomerAccount{UserId: 7, SettlementType: SettlementTypePrepaid, StartAt: 200}
	require.NoError(t, SaveCustomerAccount(DB, &switched))

	saved, err := GetCustomerAccount(7)
	require.NoError(t, err)
	require.NotNil(t, saved)
	assert.Equal(t, account.Id, saved.Id)
	assert.Equal(t, SettlementTypePrepaid, saved.SettlementType)
	assert.Zero(t, saved.CreditLimitMicroUSD)
	assert.EqualValues(t, 200, saved.StartAt)
	var count int64
	require.NoError(t, DB.Model(&CustomerAccount{}).Where("user_id = ?", 7).Count(&count).Error)
	assert.EqualValues(t, 1, count)

	missing, err := GetCustomerAccount(8)
	require.NoError(t, err)
	assert.Nil(t, missing)
}

// 已付只算收款日期 ≤ 截止时间的收款；列表按收款日期倒序。
func TestSumCustomerPaymentsCountsPaymentsUpToTheCutoff(t *testing.T) {
	resetCustomerAccountTables(t)
	for _, payment := range []CustomerPayment{
		{UserId: 1, AmountMicroUSD: USDToMicroUSD(100), PaidAt: 100},
		{UserId: 1, AmountMicroUSD: USDToMicroUSD(50.5), PaidAt: 200},
		{UserId: 1, AmountMicroUSD: USDToMicroUSD(999), PaidAt: 201},
		{UserId: 2, AmountMicroUSD: USDToMicroUSD(10), PaidAt: 150},
	} {
		require.NoError(t, CreateCustomerPayment(DB, &payment))
	}

	sums, err := SumCustomerPayments([]int{1, 2, 3}, 200)
	require.NoError(t, err)
	assert.Equal(t, map[int]int64{1: 150_500_000, 2: 10_000_000}, sums)

	listed, err := ListCustomerPayments(1, 200)
	require.NoError(t, err)
	require.Len(t, listed, 2)
	assert.EqualValues(t, 200, listed[0].PaidAt)
	all, err := ListCustomerPayments(1, 0)
	require.NoError(t, err)
	assert.Len(t, all, 3)
}

// 收款只能通过它所属的用户读取、修改和删除。
func TestCustomerPaymentBelongsToItsUser(t *testing.T) {
	resetCustomerAccountTables(t)
	payment := CustomerPayment{UserId: 1, AmountMicroUSD: 1, PaidAt: 100, Note: "first", CreatedBy: 9, UpdatedBy: 9}
	require.NoError(t, CreateCustomerPayment(DB, &payment))

	_, err := GetCustomerPayment(2, payment.Id)
	assert.ErrorIs(t, err, ErrCustomerPaymentNotFound)

	payment.AmountMicroUSD = 2
	payment.Note = "edited"
	payment.UpdatedBy = 10
	require.NoError(t, UpdateCustomerPayment(&payment))
	got, err := GetCustomerPayment(1, payment.Id)
	require.NoError(t, err)
	assert.EqualValues(t, 2, got.AmountMicroUSD)
	assert.Equal(t, "edited", got.Note)
	assert.Equal(t, 9, got.CreatedBy)
	assert.Equal(t, 10, got.UpdatedBy)

	require.NoError(t, DeleteCustomerPayment(2, payment.Id))
	_, err = GetCustomerPayment(1, payment.Id)
	require.NoError(t, err, "deleting through another user must not remove the payment")
	require.NoError(t, DeleteCustomerPayment(1, payment.Id))
	_, err = GetCustomerPayment(1, payment.Id)
	assert.ErrorIs(t, err, ErrCustomerPaymentNotFound)
}

// 已删除（软删除）的用户仍能查到名字，历史账单照常显示。
func TestGetCustomerNamesIncludesDeletedUsers(t *testing.T) {
	require.NoError(t, DB.Exec("DELETE FROM users").Error)
	t.Cleanup(func() { DB.Exec("DELETE FROM users") })
	alice := User{Username: "alice", DisplayName: "Alice", Password: "password-1", AffCode: "aff-alice"}
	bob := User{Username: "bob", DisplayName: "Bob", Password: "password-2", AffCode: "aff-bob"}
	require.NoError(t, DB.Create(&alice).Error)
	require.NoError(t, DB.Create(&bob).Error)
	require.NoError(t, DB.Delete(&bob).Error)

	names, err := GetCustomerNames([]int{alice.Id, bob.Id, 999})
	require.NoError(t, err)
	assert.Equal(t, CustomerName{Id: alice.Id, Username: "alice", DisplayName: "Alice"}, names[alice.Id])
	assert.Equal(t, "bob", names[bob.Id].Username)
	assert.NotContains(t, names, 999)
}
