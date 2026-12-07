package controller

import (
	"net/http"
	"sort"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
	"github.com/xuri/excelize/v2"
)

// billQueryMaxRows 一次对账扫描最多读多少行日志；超过时响应里的 truncated 为 true，
// 金额不完整。测试把它调小来覆盖这个标记，生产沿用导出的行数上限。
var billQueryMaxRows = model.LogExportMaxRows("xlsx")

// billStatementKey 汇总账单按「客户 × 模型」汇总本期日志。
type billStatementKey struct {
	UserId    int
	ModelName string
}

// billStatementAgg 本期按客户、模型汇总的应付、刊例与用量；usernames 记下日志里的
// 用户名，用户查不到时兜底显示。
type billStatementAgg struct {
	rows      map[billStatementKey]*billSummaryRow
	usernames map[int]string
}

func newBillStatementAgg() *billStatementAgg {
	return &billStatementAgg{rows: make(map[billStatementKey]*billSummaryRow), usernames: make(map[int]string)}
}

func (a *billStatementAgg) addBatch(logs []*model.Log) {
	for _, log := range logs {
		if log.Type != model.LogTypeConsume && log.Type != model.LogTypeRefund {
			continue
		}
		key := billStatementKey{UserId: log.UserId, ModelName: log.ModelName}
		row := a.rows[key]
		if row == nil {
			row = &billSummaryRow{}
			a.rows[key] = row
		}
		row.addLog(log, parseLogPricingInfo(log))
		if _, ok := a.usernames[log.UserId]; !ok {
			a.usernames[log.UserId] = log.Username
		}
	}
}

// customerTotals 每个客户的本期合计。
func (a *billStatementAgg) customerTotals() map[int]*billSummaryRow {
	totals := make(map[int]*billSummaryRow)
	for key, row := range a.rows {
		total := totals[key.UserId]
		if total == nil {
			total = &billSummaryRow{}
			totals[key.UserId] = total
		}
		total.merge(row)
	}
	return totals
}

// billAccountTotalsDTO 客户账户截至 AsOf 的金额：累计应付从起算时间算起，已付是 AsOf 之前的全部收款。
type billAccountTotalsDTO struct {
	AsOf         int64   `json:"as_of"`
	PayableUSD   float64 `json:"payable_usd"`
	PaidUSD      float64 `json:"paid_usd"`
	PendingUSD   float64 `json:"pending_usd"`
	RemainingUSD float64 `json:"remaining_usd"`
	PayableCNY   float64 `json:"payable_cny"`
	PaidCNY      float64 `json:"paid_cny"`
	PendingCNY   float64 `json:"pending_cny"`
	RemainingCNY float64 `json:"remaining_cny"`
}

// newBillAccountTotals 待付 = max(0, 累计应付 − 已付)；剩余 = 授信额度 + 已付 − 累计应付，可为负。
func newBillAccountTotals(account *model.CustomerAccount, payableQuota int64, paidMicroUSD int64, asOf int64, rate float64) *billAccountTotalsDTO {
	payable := roundBillFigure(float64(payableQuota) / common.QuotaPerUnit)
	paid := model.MicroUSDToUSD(paidMicroUSD)
	credit := model.MicroUSDToUSD(account.CreditLimitMicroUSD)
	pending := roundBillFigure(max(0, payable-paid))
	remaining := roundBillFigure(credit + paid - payable)
	return &billAccountTotalsDTO{
		AsOf:         asOf,
		PayableUSD:   payable,
		PaidUSD:      paid,
		PendingUSD:   pending,
		RemainingUSD: remaining,
		PayableCNY:   roundBillFigure(payable * rate),
		PaidCNY:      roundBillFigure(paid * rate),
		PendingCNY:   roundBillFigure(pending * rate),
		RemainingCNY: roundBillFigure(remaining * rate),
	}
}

// billAccountTotals 查询一个客户截至 asOf 的累计应付（按 user_id 一条 SQL 求和）与已付。
func billAccountTotals(account *model.CustomerAccount, asOf int64, rate float64) (*billAccountTotalsDTO, error) {
	payable, err := model.SumUserNetQuota(account.UserId, account.StartAt, asOf)
	if err != nil {
		return nil, err
	}
	paid, err := model.SumCustomerPayments([]int{account.UserId}, asOf)
	if err != nil {
		return nil, err
	}
	return newBillAccountTotals(account, payable, paid[account.UserId], asOf, rate), nil
}

// billStatementLineDTO 汇总账单的一行：一个模型、一个客户或全部合计的本期金额。
type billStatementLineDTO struct {
	ModelName        string   `json:"model_name,omitempty"`
	RequestCount     int      `json:"request_count"`
	PromptTokens     int      `json:"prompt_tokens"`
	CompletionTokens int      `json:"completion_tokens"`
	ListAmountUSD    float64  `json:"list_amount_usd"`
	AmountUSD        float64  `json:"amount_usd"`
	AmountCNY        float64  `json:"amount_cny"`
	DiscountRatio    *float64 `json:"discount_ratio"`
	RatioSource      string   `json:"ratio_source"`
}

func newBillStatementLine(modelName string, row *billSummaryRow, rate float64) billStatementLineDTO {
	usd := roundBillFigure(float64(row.Quota) / common.QuotaPerUnit)
	return billStatementLineDTO{
		ModelName:        modelName,
		RequestCount:     row.RequestCount,
		PromptTokens:     row.PromptTokens,
		CompletionTokens: row.CompletionTokens,
		ListAmountUSD:    roundBillFigure(row.ListQuota / common.QuotaPerUnit),
		AmountUSD:        usd,
		AmountCNY:        roundBillFigure(usd * rate),
		DiscountRatio:    billDiscountRatio(row.Quota, row.ListQuota),
		RatioSource:      row.ratios.source(),
	}
}

type billStatementPeriodDTO struct {
	Total  billStatementLineDTO   `json:"total"`
	Models []billStatementLineDTO `json:"models"`
}

// billStatementDTO 一个客户的汇总账单；未设置账户时 account 与 totals 为 null。
// truncated 为 true 时扫描到行数上限就停了，本期金额与账户金额可能不完整。
type billStatementDTO struct {
	Customer     model.CustomerName     `json:"customer"`
	Account      *customerAccountDTO    `json:"account"`
	Totals       *billAccountTotalsDTO  `json:"totals"`
	Period       billStatementPeriodDTO `json:"period"`
	Payments     []customerPaymentDTO   `json:"payments"`
	ExchangeRate float64                `json:"exchange_rate"`
	Truncated    bool                   `json:"truncated"`
}

// billStatementQuery 汇总账单的查询条件；结束时间缺省为当前时间，账户金额截至结束时间。
type billStatementQuery struct {
	start, end           int64
	rate                 float64
	modelName, tokenName string
}

func parseBillStatementQuery(c *gin.Context) billStatementQuery {
	start, _ := strconv.ParseInt(c.Query("start_timestamp"), 10, 64)
	end, _ := strconv.ParseInt(c.Query("end_timestamp"), 10, 64)
	if end <= 0 {
		end = common.GetTimestamp()
	}
	return billStatementQuery{
		start:     start,
		end:       end,
		rate:      billSummaryRate(c),
		modelName: c.Query("model_name"),
		tokenName: c.Query("token_name"),
	}
}

// buildBillStatement 组装一个客户的汇总账单；withDetail=false（客户本人）时收款只给日期和金额。
func buildBillStatement(userId int, agg *billStatementAgg, q billStatementQuery, withDetail bool) (billStatementDTO, error) {
	names, err := model.GetCustomerNames([]int{userId})
	if err != nil {
		return billStatementDTO{}, err
	}
	customer, ok := names[userId]
	if !ok {
		customer = model.CustomerName{Id: userId, Username: agg.usernames[userId]}
	}
	total := &billSummaryRow{}
	models := make([]billStatementLineDTO, 0)
	for key, row := range agg.rows {
		if key.UserId != userId {
			continue
		}
		total.merge(row)
		models = append(models, newBillStatementLine(key.ModelName, row, q.rate))
	}
	sort.Slice(models, func(i, j int) bool {
		if models[i].AmountUSD != models[j].AmountUSD {
			return models[i].AmountUSD > models[j].AmountUSD
		}
		return models[i].ModelName < models[j].ModelName
	})
	statement := billStatementDTO{
		Customer:     customer,
		Period:       billStatementPeriodDTO{Total: newBillStatementLine("", total, q.rate), Models: models},
		Payments:     []customerPaymentDTO{},
		ExchangeRate: q.rate,
	}
	account, err := model.GetCustomerAccount(userId)
	if err != nil || account == nil {
		return statement, err
	}
	statement.Account = newCustomerAccountDTO(account)
	if statement.Totals, err = billAccountTotals(account, q.end, q.rate); err != nil {
		return statement, err
	}
	statement.Payments, err = customerPaymentDTOs(userId, q.end, withDetail)
	return statement, err
}

// QueryBillStatementAll 管理员查看一个客户的汇总账单（user_id 必填）。
func QueryBillStatementAll(c *gin.Context) {
	userId, _ := strconv.Atoi(c.Query("user_id"))
	if userId <= 0 {
		common.ApiErrorT(c, "Invalid user ID")
		return
	}
	q := parseBillStatementQuery(c)
	channel, _ := strconv.Atoi(c.Query("channel"))
	agg := newBillStatementAgg()
	truncated, err := model.GetAllLogsForExport(model.LogTypeUnknown, q.start, q.end, q.modelName, "", userId,
		q.tokenName, channel, "", "", billQueryMaxRows, func(batch []*model.Log) error {
			agg.addBatch(batch)
			return nil
		})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	statement, err := buildBillStatement(userId, agg, q, true)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	statement.Truncated = truncated
	common.ApiSuccess(c, statement)
}

// QueryBillStatementSelf 客户查看自己的汇总账单；和自助账单一样受 LogExportEnabled 控制。
func QueryBillStatementSelf(c *gin.Context) {
	if !common.LogExportEnabled {
		common.ApiErrorStatus(c, http.StatusForbidden, common.NewMessage("Bill export is disabled"))
		return
	}
	userId := c.GetInt("id")
	q := parseBillStatementQuery(c)
	agg := newBillStatementAgg()
	truncated, err := model.GetUserLogsForExport(userId, model.LogTypeUnknown, q.start, q.end, q.modelName,
		q.tokenName, "", "", billQueryMaxRows, func(batch []*model.Log) error {
			agg.addBatch(batch)
			return nil
		})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	statement, err := buildBillStatement(userId, agg, q, false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	statement.Truncated = truncated
	common.ApiSuccess(c, statement)
}

// billCustomerRowDTO 客户汇总的一行：本期金额按筛选条件统计；账户金额截至结束时间，未设置账户时为 null。
type billCustomerRowDTO struct {
	Customer       model.CustomerName    `json:"customer"`
	SettlementType string                `json:"settlement_type"`
	CreditLimitUSD float64               `json:"credit_limit_usd"`
	Period         billStatementLineDTO  `json:"period"`
	Totals         *billAccountTotalsDTO `json:"totals"`
}

type billCustomersPageDTO struct {
	Items    []billCustomerRowDTO `json:"items"`
	Total    int                  `json:"total"`
	Page     int                  `json:"page"`
	PageSize int                  `json:"page_size"`
	Summary  billStatementLineDTO `json:"summary"`
	// truncated 为 true 时扫描到行数上限就停了，本期金额和客户集合可能不完整。
	Truncated bool `json:"truncated"`
}

// loadCustomerAccounts 全部客户账户，按 user_id 索引。
func loadCustomerAccounts() (map[int]*model.CustomerAccount, error) {
	list, err := model.ListCustomerAccounts()
	if err != nil {
		return nil, err
	}
	accounts := make(map[int]*model.CustomerAccount, len(list))
	for i := range list {
		accounts[list[i].UserId] = &list[i]
	}
	return accounts, nil
}

// billCustomerRows 列出本期有消费的客户和设置了账户的客户（并集），按本期应付倒序；不含账户金额。
func billCustomerRows(agg *billStatementAgg, accounts map[int]*model.CustomerAccount, rate float64) []billCustomerRowDTO {
	totals := agg.customerTotals()
	for userId := range accounts {
		if totals[userId] == nil {
			totals[userId] = &billSummaryRow{}
		}
	}
	rows := make([]billCustomerRowDTO, 0, len(totals))
	for userId, total := range totals {
		row := billCustomerRowDTO{
			Customer: model.CustomerName{Id: userId, Username: agg.usernames[userId]},
			Period:   newBillStatementLine("", total, rate),
		}
		if account := accounts[userId]; account != nil {
			row.SettlementType = account.SettlementType
			row.CreditLimitUSD = model.MicroUSDToUSD(account.CreditLimitMicroUSD)
		}
		rows = append(rows, row)
	}
	sort.Slice(rows, func(i, j int) bool {
		if rows[i].Period.AmountUSD != rows[j].Period.AmountUSD {
			return rows[i].Period.AmountUSD > rows[j].Period.AmountUSD
		}
		return rows[i].Customer.Id < rows[j].Customer.Id
	})
	return rows
}

// fillBillCustomerAccounts 为传入的行补上当前的用户名、显示名和截至 asOf 的账户金额。
// 累计应付是账户口径，不受本期的模型、令牌筛选影响。
func fillBillCustomerAccounts(rows []billCustomerRowDTO, accounts map[int]*model.CustomerAccount, asOf int64, rate float64) error {
	ids := make([]int, 0, len(rows))
	for _, row := range rows {
		ids = append(ids, row.Customer.Id)
	}
	names, err := model.GetCustomerNames(ids)
	if err != nil {
		return err
	}
	paid, err := model.SumCustomerPayments(ids, asOf)
	if err != nil {
		return err
	}
	for i := range rows {
		row := &rows[i]
		if name, ok := names[row.Customer.Id]; ok {
			row.Customer = name
		}
		account := accounts[row.Customer.Id]
		if account == nil {
			continue
		}
		payable, err := model.SumUserNetQuota(account.UserId, account.StartAt, asOf)
		if err != nil {
			return err
		}
		row.Totals = newBillAccountTotals(account, payable, paid[account.UserId], asOf, rate)
	}
	return nil
}

// billSettlementLabel Excel 里的结算方式文案。
func billSettlementLabel(settlementType string) string {
	switch settlementType {
	case model.SettlementTypeCredit:
		return "授信"
	case model.SettlementTypePrepaid:
		return "预付"
	default:
		return "未设置"
	}
}

// QueryBillCustomers 管理员的客户汇总列表（分页）；账户金额只为当前页的客户计算。
func QueryBillCustomers(c *gin.Context) {
	q := parseBillStatementQuery(c)
	channel, _ := strconv.Atoi(c.Query("channel"))
	page, pageSize := parseBillSummaryPaging(c)
	agg := newBillStatementAgg()
	truncated, err := model.GetAllLogsForExport(model.LogTypeUnknown, q.start, q.end, q.modelName, "", 0,
		q.tokenName, channel, "", "", billQueryMaxRows, func(batch []*model.Log) error {
			agg.addBatch(batch)
			return nil
		})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	accounts, err := loadCustomerAccounts()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	rows := billCustomerRows(agg, accounts, q.rate)
	summary := &billSummaryRow{}
	for _, row := range agg.rows {
		summary.merge(row)
	}
	start := min(max((page-1)*pageSize, 0), len(rows))
	end := min(start+pageSize, len(rows))
	items := rows[start:end]
	if err := fillBillCustomerAccounts(items, accounts, q.end, q.rate); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, billCustomersPageDTO{
		Items:     items,
		Total:     len(rows),
		Page:      page,
		PageSize:  pageSize,
		Summary:   newBillStatementLine("", summary, q.rate),
		Truncated: truncated,
	})
}

// billCustomersSheetName 管理员导出全部客户时附的客户汇总表，列与页面的客户汇总一致。
const billCustomersSheetName = "客户汇总"

func writeBillCustomersSheet(f *excelize.File, styles billExcelStyles, rows []billCustomerRowDTO) error {
	money := func(v float64) excelize.Cell {
		return excelize.Cell{Value: roundTo6(v), StyleID: styles.money}
	}
	layout := billSheetLayout{
		prefix: billCustomersSheetName,
		headers: []string{
			"客户ID", "用户名", "显示名", "结算方式", "授信额度(美元)",
			"本期刊例金额(美元)", "本期折扣", "本期应付(美元)", "本期应付(人民币)",
			"已付(美元)", "待付(美元)", "剩余(美元)",
		},
		widths: []float64{10, 16, 16, 10, 16, 18, 10, 16, 18, 14, 14, 14},
	}
	out := make([][]any, 0, len(rows))
	for _, row := range rows {
		// 未设置账户的客户，账户相关的列留空。
		var discount, credit, paid, pending, remaining any
		if row.Period.DiscountRatio != nil {
			discount = *row.Period.DiscountRatio
		}
		if row.Totals != nil {
			credit = money(row.CreditLimitUSD)
			paid = money(row.Totals.PaidUSD)
			pending = money(row.Totals.PendingUSD)
			remaining = money(row.Totals.RemainingUSD)
		}
		out = append(out, []any{
			row.Customer.Id, row.Customer.Username, row.Customer.DisplayName,
			billSettlementLabel(row.SettlementType), credit,
			money(row.Period.ListAmountUSD), discount, money(row.Period.AmountUSD), money(row.Period.AmountCNY),
			paid, pending, remaining,
		})
	}
	return writeBillRowsSheet(f, layout, styles, out)
}
