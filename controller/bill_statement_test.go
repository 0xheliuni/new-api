package controller

import (
	"math"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/xuri/excelize/v2"
)

func usdQuota(usd float64) int64 {
	return int64(math.Round(usd * common.QuotaPerUnit))
}

// 待付 = max(0, 累计应付 − 已付)；剩余 = 授信额度 + 已付 − 累计应付，可为负；预付的授信额度为 0。
// 金额都不以 -0 进入 JSON（前端会显示成 "-$0.00"）。
func TestNewBillAccountTotalsAppliesTheFormulas(t *testing.T) {
	cases := []struct {
		name                                         string
		creditUSD, payableUSD, paidUSD               float64
		wantPayable, wantPaid, wantPending, wantLeft float64
	}{
		{"credit within the limit", 1000, 300, 100, 300, 100, 200, 800},
		{"prepaid with balance left", 0, 300, 500, 300, 500, 0, 200},
		{"prepaid overdrawn", 0, 600, 500, 600, 500, 100, -100},
		{"settled exactly", 0, 250, 250, 250, 250, 0, 0},
		// 浮点运算 0.7 + 0.1 − 0.8 = -1.1e-16，按 6 位小数舍入后是 -0。
		{"credit and payments cancel the payable", 0.7, 0.8, 0.1, 0.8, 0.1, 0.7, 0},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			account := &model.CustomerAccount{UserId: 2, CreditLimitMicroUSD: model.USDToMicroUSD(tc.creditUSD)}
			totals := newBillAccountTotals(account, usdQuota(tc.payableUSD), model.USDToMicroUSD(tc.paidUSD), 99, 7)
			assert.Equal(t, tc.wantPayable, totals.PayableUSD)
			assert.Equal(t, tc.wantPaid, totals.PaidUSD)
			assert.Equal(t, tc.wantPending, totals.PendingUSD)
			assert.Equal(t, tc.wantLeft, totals.RemainingUSD)
			assert.Equal(t, roundTo6(tc.wantLeft*7), totals.RemainingCNY)
			assert.EqualValues(t, 99, totals.AsOf)
			body, err := common.Marshal(totals)
			require.NoError(t, err)
			assert.NotRegexp(t, `:-0[,}]`, string(body))
		})
	}
}

// 一个模型的消费全部退款后，刊例只剩浮点残差：本期金额按显示精度为 0，不给折扣，也不以 -0 进入 JSON。
func TestNewBillStatementLineNeverEmitsNegativeZero(t *testing.T) {
	agg := newBillStatementAgg()
	// 流式顺序（created_at DESC）：刊例 -5997/0.7 -1000/0.7 +5997/0.7 +1000/0.7 剩 -6.8e-13。
	agg.addBatch([]*model.Log{
		{UserId: 2, Type: model.LogTypeRefund, CreatedAt: 40, ModelName: "m", Quota: 5997, Other: `{"group_ratio":0.7}`},
		{UserId: 2, Type: model.LogTypeRefund, CreatedAt: 30, ModelName: "m", Quota: 1000, Other: `{"group_ratio":0.7}`},
		{UserId: 2, Type: model.LogTypeConsume, CreatedAt: 20, ModelName: "m", Quota: 5997, Other: `{"group_ratio":0.7}`},
		{UserId: 2, Type: model.LogTypeConsume, CreatedAt: 10, ModelName: "m", Quota: 1000, Other: `{"group_ratio":0.7}`},
	})
	line := newBillStatementLine("m", agg.rows[billStatementKey{UserId: 2, ModelName: "m"}], 7)
	assert.Zero(t, line.ListAmountUSD)
	assert.Nil(t, line.DiscountRatio)
	body, err := common.Marshal(line)
	require.NoError(t, err)
	assert.NotRegexp(t, `:-0[,}]`, string(body))
}

// 账户金额截至结束时间：起算时间之前的消费不计；结束时间之后的消费和收款不计；
// 起算时间之前的收款计入。本期金额只算开始到结束时间。
func TestQueryBillStatementAllComputesTheAccountAsOfTheEndTime(t *testing.T) {
	billingAccountTestDB(t)
	const startAt, periodStart, periodEnd = int64(1_700_000_000), int64(1_700_100_000), int64(1_700_200_000)
	require.NoError(t, model.SaveCustomerAccount(model.DB, &model.CustomerAccount{
		UserId: 2, SettlementType: model.SettlementTypeCredit, CreditLimitMicroUSD: model.USDToMicroUSD(1000), StartAt: startAt,
	}))
	for _, payment := range []model.CustomerPayment{
		{UserId: 2, AmountMicroUSD: model.USDToMicroUSD(40), PaidAt: startAt - 10, Note: "before the start", UpdatedBy: 1},
		{UserId: 2, AmountMicroUSD: model.USDToMicroUSD(60), PaidAt: periodEnd, Note: "on the end day", UpdatedBy: 1},
		{UserId: 2, AmountMicroUSD: model.USDToMicroUSD(999), PaidAt: periodEnd + 1, UpdatedBy: 1},
	} {
		require.NoError(t, model.CreateCustomerPayment(model.DB, &payment))
	}
	for _, log := range []*model.Log{
		{UserId: 2, Username: "customer", Type: model.LogTypeConsume, CreatedAt: startAt - 1, ModelName: "m-a", Quota: int(usdQuota(500)), Other: `{"group_ratio":0.8}`},
		{UserId: 2, Username: "customer", Type: model.LogTypeConsume, CreatedAt: startAt + 1, ModelName: "m-a", Quota: int(usdQuota(100)), Other: `{"group_ratio":0.8}`},
		{UserId: 2, Username: "customer", Type: model.LogTypeConsume, CreatedAt: periodStart, ModelName: "m-a", Quota: int(usdQuota(80)), PromptTokens: 10, Other: `{"group_ratio":0.8}`},
		{UserId: 2, Username: "customer", Type: model.LogTypeConsume, CreatedAt: periodStart + 5, ModelName: "m-b", Quota: int(usdQuota(140)), Other: `{"group_ratio":1,"user_group_ratio":0.7}`},
		{UserId: 2, Username: "customer", Type: model.LogTypeRefund, CreatedAt: periodEnd, ModelName: "m-b", Quota: int(usdQuota(14)), Other: `{"group_ratio":1,"user_group_ratio":0.7}`},
		{UserId: 2, Username: "customer", Type: model.LogTypeConsume, CreatedAt: periodEnd + 1, ModelName: "m-a", Quota: int(usdQuota(700)), Other: `{"group_ratio":0.8}`},
		{UserId: 4, Username: "other", Type: model.LogTypeConsume, CreatedAt: periodStart, ModelName: "m-a", Quota: int(usdQuota(5)), Other: `{"group_ratio":1}`},
	} {
		require.NoError(t, model.LOG_DB.Create(log).Error)
	}

	c, rec := billQueryContext("/api/log/bill/statement?user_id=2&start_timestamp=1700100000&end_timestamp=1700200000&exchange_rate=7")
	QueryBillStatementAll(c)
	ok, msg, statement := decodeBillingResponse[billStatementDTO](t, rec)
	require.True(t, ok, msg)
	assert.False(t, statement.Truncated)
	assert.Contains(t, rec.Body.String(), `"truncated":false`, "the flag is always present")

	assert.Equal(t, "customer", statement.Customer.Username)
	require.NotNil(t, statement.Account)
	require.NotNil(t, statement.Totals)
	assert.Equal(t, 306.0, statement.Totals.PayableUSD) // 100 + 80 + 140 − 14
	assert.Equal(t, 100.0, statement.Totals.PaidUSD)    // 40 + 60
	assert.Equal(t, 206.0, statement.Totals.PendingUSD)
	assert.Equal(t, 794.0, statement.Totals.RemainingUSD)

	assert.Equal(t, 206.0, statement.Period.Total.AmountUSD) // 80 + 140 − 14
	require.Len(t, statement.Period.Models, 2)
	first, second := statement.Period.Models[0], statement.Period.Models[1]
	assert.Equal(t, "m-b", first.ModelName)
	assert.Equal(t, 126.0, first.AmountUSD)
	assert.Equal(t, 180.0, first.ListAmountUSD)
	require.NotNil(t, first.DiscountRatio)
	assert.Equal(t, 0.7, *first.DiscountRatio)
	assert.Equal(t, billRatioSourceDedicated, first.RatioSource)
	assert.Equal(t, "m-a", second.ModelName)
	assert.Equal(t, billRatioSourceGroup, second.RatioSource)
	assert.Equal(t, billRatioSourceMixed, statement.Period.Total.RatioSource)

	require.Len(t, statement.Payments, 2)
	assert.Equal(t, "on the end day", statement.Payments[0].Note)
	assert.Equal(t, "operator", statement.Payments[0].Operator)

	// 扫描到行数上限就停：本期该客户有 3 条日志，上限设为 2 时必须告诉调用方金额不完整。
	prevMaxRows := billQueryMaxRows
	billQueryMaxRows = 2
	t.Cleanup(func() { billQueryMaxRows = prevMaxRows })
	c, rec = billQueryContext("/api/log/bill/statement?user_id=2&start_timestamp=1700100000&end_timestamp=1700200000")
	QueryBillStatementAll(c)
	ok, msg, statement = decodeBillingResponse[billStatementDTO](t, rec)
	require.True(t, ok, msg)
	assert.True(t, statement.Truncated)
	assert.Contains(t, rec.Body.String(), `"truncated":true`)
}

// 客户本人的汇总账单：收款只给日期和金额；导出功能关闭时拒绝。
func TestQueryBillStatementSelfHidesPaymentDetails(t *testing.T) {
	billingAccountTestDB(t)
	require.NoError(t, model.SaveCustomerAccount(model.DB, &model.CustomerAccount{UserId: 2, SettlementType: model.SettlementTypePrepaid, StartAt: 1}))
	require.NoError(t, model.CreateCustomerPayment(model.DB, &model.CustomerPayment{UserId: 2, AmountMicroUSD: 1_000_000, PaidAt: 5, Note: "internal note", UpdatedBy: 1}))

	c, rec := billQueryContext("/api/log/self/bill/statement?end_timestamp=10")
	c.Set("id", 2)
	QueryBillStatementSelf(c)
	ok, msg, statement := decodeBillingResponse[billStatementDTO](t, rec)
	require.True(t, ok, msg)
	require.Len(t, statement.Payments, 1)
	assert.Equal(t, 1.0, statement.Payments[0].AmountUSD)
	assert.NotContains(t, rec.Body.String(), "internal note")
	assert.NotContains(t, rec.Body.String(), "operator")

	prev := common.LogExportEnabled
	common.LogExportEnabled = false
	t.Cleanup(func() { common.LogExportEnabled = prev })
	c, rec = billQueryContext("/api/log/self/bill/statement")
	c.Set("id", 2)
	QueryBillStatementSelf(c)
	assert.Equal(t, 403, rec.Code)
}

// 客户汇总：列出本期有消费的客户和设置了账户的客户（并集），按本期应付倒序；账户金额只算当前页。
func TestQueryBillCustomersListsConsumersAndAccountHolders(t *testing.T) {
	billingAccountTestDB(t)
	require.NoError(t, model.SaveCustomerAccount(model.DB, &model.CustomerAccount{UserId: 2, SettlementType: model.SettlementTypeCredit, CreditLimitMicroUSD: model.USDToMicroUSD(100), StartAt: 1}))
	require.NoError(t, model.SaveCustomerAccount(model.DB, &model.CustomerAccount{UserId: 3, SettlementType: model.SettlementTypePrepaid, StartAt: 1}))
	for _, log := range []*model.Log{
		{UserId: 2, Username: "customer", Type: model.LogTypeConsume, CreatedAt: 50, ModelName: "m", Quota: int(usdQuota(10)), Other: `{"group_ratio":1}`},
		{UserId: 4, Username: "other", Type: model.LogTypeConsume, CreatedAt: 50, ModelName: "m", Quota: int(usdQuota(30)), Other: `{"group_ratio":1}`},
	} {
		require.NoError(t, model.LOG_DB.Create(log).Error)
	}

	c, rec := billQueryContext("/api/log/bill/customers?start_timestamp=1&end_timestamp=100&exchange_rate=7&p=1&page_size=20")
	QueryBillCustomers(c)
	ok, msg, page := decodeBillingResponse[billCustomersPageDTO](t, rec)
	require.True(t, ok, msg)
	require.Equal(t, 3, page.Total)
	assert.False(t, page.Truncated)
	ids := []int{page.Items[0].Customer.Id, page.Items[1].Customer.Id, page.Items[2].Customer.Id}
	assert.Equal(t, []int{4, 2, 3}, ids)
	assert.Nil(t, page.Items[0].Totals, "a user without an account has no account figures")
	require.NotNil(t, page.Items[1].Totals)
	assert.Equal(t, 90.0, page.Items[1].Totals.RemainingUSD)
	assert.Equal(t, model.SettlementTypePrepaid, page.Items[2].SettlementType)
	assert.Zero(t, page.Items[2].Period.AmountUSD)
	assert.Equal(t, 40.0, page.Summary.AmountUSD)

	c, rec = billQueryContext("/api/log/bill/customers?start_timestamp=1&end_timestamp=100&p=2&page_size=1")
	QueryBillCustomers(c)
	ok, msg, page = decodeBillingResponse[billCustomersPageDTO](t, rec)
	require.True(t, ok, msg)
	require.Len(t, page.Items, 1)
	assert.Equal(t, 2, page.Items[0].Customer.Id)
	assert.Equal(t, "customer", page.Items[0].Customer.DisplayName)

	// 扫描到行数上限就停：本期有 2 条日志，上限设为 1 时必须告诉调用方合计不完整。
	prevMaxRows := billQueryMaxRows
	billQueryMaxRows = 1
	t.Cleanup(func() { billQueryMaxRows = prevMaxRows })
	c, rec = billQueryContext("/api/log/bill/customers?start_timestamp=1&end_timestamp=100")
	QueryBillCustomers(c)
	ok, msg, page = decodeBillingResponse[billCustomersPageDTO](t, rec)
	require.True(t, ok, msg)
	assert.True(t, page.Truncated)
	assert.Contains(t, rec.Body.String(), `"truncated":true`)
}

// 导出一个客户：封面带账户金额，没有客户汇总表；导出全部客户：附客户汇总表，封面第一。
func TestExportBillSummaryAllAddsTheAccountFigures(t *testing.T) {
	billingAccountTestDB(t)
	require.NoError(t, model.SaveCustomerAccount(model.DB, &model.CustomerAccount{UserId: 2, SettlementType: model.SettlementTypeCredit, CreditLimitMicroUSD: model.USDToMicroUSD(100), StartAt: 1}))
	require.NoError(t, model.CreateCustomerPayment(model.DB, &model.CustomerPayment{UserId: 2, AmountMicroUSD: model.USDToMicroUSD(4), PaidAt: 20, UpdatedBy: 1}))
	for _, log := range []*model.Log{
		{UserId: 2, Username: "customer", Type: model.LogTypeConsume, CreatedAt: 50, ModelName: "m", Quota: int(usdQuota(10)), Other: `{"group_ratio":1}`},
		{UserId: 4, Username: "other", Type: model.LogTypeConsume, CreatedAt: 50, ModelName: "m", Quota: int(usdQuota(30)), Other: `{"group_ratio":1}`},
	} {
		require.NoError(t, model.LOG_DB.Create(log).Error)
	}

	c, rec := billQueryContext("/api/log/bill/export?user_id=2&start_timestamp=1&end_timestamp=100&exchange_rate=7")
	ExportBillSummaryAll(c)
	f, err := excelize.OpenReader(rec.Body)
	require.NoError(t, err, rec.Body.String())
	sheets := f.GetSheetList()
	assert.Equal(t, billCoverSheetName, sheets[0])
	assert.NotContains(t, sheets, billCustomersSheetName)
	customer, _ := f.GetCellValue(billCoverSheetName, "B4")
	assert.Equal(t, "customer", customer)
	pending, _ := f.GetCellValue(billCoverSheetName, "B23")
	assert.Equal(t, "6.000000", pending) // 10 − 4

	c, rec = billQueryContext("/api/log/bill/export?start_timestamp=1&end_timestamp=100&exchange_rate=7")
	ExportBillSummaryAll(c)
	f, err = excelize.OpenReader(rec.Body)
	require.NoError(t, err, rec.Body.String())
	sheets = f.GetSheetList()
	require.GreaterOrEqual(t, len(sheets), 2)
	assert.Equal(t, []string{billCoverSheetName, billCustomersSheetName}, sheets[:2])
	rows, err := f.GetRows(billCustomersSheetName)
	require.NoError(t, err)
	require.Len(t, rows, 3)
	assert.Equal(t, "4", rows[1][0])
	assert.Equal(t, "未设置", rows[1][3])
	assert.Equal(t, "2", rows[2][0])
	assert.Equal(t, "授信", rows[2][3])
}

// 汇总账单与客户汇总都按 channel 筛选，和导出、明细账单一致；不传或传非法值按不筛选。
// 账户金额是账户口径（起算时间到结束时间的全部消费），不随渠道筛选变化。
func TestBillStatementHandlersFilterByChannel(t *testing.T) {
	billingAccountTestDB(t)
	require.NoError(t, model.SaveCustomerAccount(model.DB, &model.CustomerAccount{
		UserId: 2, SettlementType: model.SettlementTypeCredit, CreditLimitMicroUSD: model.USDToMicroUSD(1000), StartAt: 1,
	}))
	for _, log := range []*model.Log{
		{UserId: 2, Username: "customer", Type: model.LogTypeConsume, CreatedAt: 50, ChannelId: 1, ModelName: "m", Quota: int(usdQuota(10)), Other: `{"group_ratio":1}`},
		{UserId: 2, Username: "customer", Type: model.LogTypeConsume, CreatedAt: 60, ChannelId: 2, ModelName: "m", Quota: int(usdQuota(25)), Other: `{"group_ratio":1}`},
		{UserId: 4, Username: "other", Type: model.LogTypeConsume, CreatedAt: 50, ChannelId: 2, ModelName: "m", Quota: int(usdQuota(5)), Other: `{"group_ratio":1}`},
	} {
		require.NoError(t, model.LOG_DB.Create(log).Error)
	}

	c, rec := billQueryContext("/api/log/bill/statement?user_id=2&start_timestamp=1&end_timestamp=100")
	QueryBillStatementAll(c)
	ok, msg, statement := decodeBillingResponse[billStatementDTO](t, rec)
	require.True(t, ok, msg)
	assert.Equal(t, 35.0, statement.Period.Total.AmountUSD, "without a channel both channels count")

	c, rec = billQueryContext("/api/log/bill/statement?user_id=2&start_timestamp=1&end_timestamp=100&channel=2")
	QueryBillStatementAll(c)
	ok, msg, statement = decodeBillingResponse[billStatementDTO](t, rec)
	require.True(t, ok, msg)
	assert.Equal(t, 25.0, statement.Period.Total.AmountUSD)
	require.NotNil(t, statement.Totals)
	assert.Equal(t, 35.0, statement.Totals.PayableUSD, "the account figure covers the whole account")

	c, rec = billQueryContext("/api/log/bill/statement?user_id=2&start_timestamp=1&end_timestamp=100&channel=none")
	QueryBillStatementAll(c)
	ok, msg, statement = decodeBillingResponse[billStatementDTO](t, rec)
	require.True(t, ok, msg)
	assert.Equal(t, 35.0, statement.Period.Total.AmountUSD, "an unparsable channel does not filter")

	c, rec = billQueryContext("/api/log/bill/customers?start_timestamp=1&end_timestamp=100&p=1&page_size=20")
	QueryBillCustomers(c)
	ok, msg, page := decodeBillingResponse[billCustomersPageDTO](t, rec)
	require.True(t, ok, msg)
	assert.Equal(t, 40.0, page.Summary.AmountUSD)

	c, rec = billQueryContext("/api/log/bill/customers?start_timestamp=1&end_timestamp=100&channel=2&p=1&page_size=20")
	QueryBillCustomers(c)
	ok, msg, page = decodeBillingResponse[billCustomersPageDTO](t, rec)
	require.True(t, ok, msg)
	assert.Equal(t, 30.0, page.Summary.AmountUSD)
	require.Equal(t, 2, page.Total)
	assert.Equal(t, []int{2, 4}, []int{page.Items[0].Customer.Id, page.Items[1].Customer.Id})
	assert.Equal(t, 25.0, page.Items[0].Period.AmountUSD)
	assert.Equal(t, 5.0, page.Items[1].Period.AmountUSD)
}
