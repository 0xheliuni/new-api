package controller

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/gin-gonic/gin"
)

type billSummaryItemDTO struct {
	Date     string `json:"date"`
	Username string `json:"username"`
	// ChannelId 客户本人的账单为 nil，不输出渠道。
	ChannelId           *int     `json:"channel_id,omitempty"`
	TokenName           string   `json:"token_name"`
	ModelName           string   `json:"model_name"`
	BillingRecords      int      `json:"billing_records"`
	RequestCount        int      `json:"request_count"`
	ListAmountUSD       float64  `json:"list_amount_usd"`
	AmountUSD           float64  `json:"amount_usd"`
	ExchangeRate        float64  `json:"exchange_rate"`
	AmountCNY           float64  `json:"amount_cny"`
	PromptTokens        int      `json:"prompt_tokens"`
	CompletionTokens    int      `json:"completion_tokens"`
	CacheReadTokens     int      `json:"cache_read_tokens"`
	CacheCreationTokens int      `json:"cache_creation_tokens"`
	DiscountRatio       *float64 `json:"discount_ratio"`
	RatioSource         string   `json:"ratio_source"`
	// BucketEnd 标记时段（日/周/月）的最后一行，BucketTotal 是该时段的合计，前端据此插小计行。
	BucketEnd   bool                  `json:"bucket_end,omitempty"`
	BucketTotal *billSummaryBucketDTO `json:"bucket_total,omitempty"`
}

// billSummaryBucketDTO 一个时段的合计。
type billSummaryBucketDTO struct {
	RequestCount        int      `json:"request_count"`
	PromptTokens        int      `json:"prompt_tokens"`
	CompletionTokens    int      `json:"completion_tokens"`
	CacheReadTokens     int      `json:"cache_read_tokens"`
	CacheCreationTokens int      `json:"cache_creation_tokens"`
	ListAmountUSD       float64  `json:"list_amount_usd"`
	AmountUSD           float64  `json:"amount_usd"`
	AmountCNY           float64  `json:"amount_cny"`
	DiscountRatio       *float64 `json:"discount_ratio"`
}

// billDiscountRatio 折扣 = 应付 ÷ 刊例；刊例金额按显示精度为 0（免费、无定价，或退款抵消消费后
// 只剩浮点残差）时返回 nil，界面不显示。
func billDiscountRatio(quota int, listQuota float64) *float64 {
	if roundBillFigure(listQuota/common.QuotaPerUnit) == 0 {
		return nil
	}
	ratio := roundBillFigure(float64(quota) / listQuota)
	return &ratio
}

// roundBillFigure rounds an amount or ratio to the six decimals the bill
// shows. A value that rounds to zero comes back as 0, never -0, which JSON
// would print as "-0".
func roundBillFigure(v float64) float64 {
	v = roundTo6(v)
	if v == 0 {
		return 0
	}
	return v
}

type billSummaryTotalsDTO struct {
	TotalBillingRecords      int     `json:"total_billing_records"`
	TotalRequestCount        int     `json:"total_request_count"`
	TotalListAmountUSD       float64 `json:"total_list_amount_usd"`
	TotalAmountUSD           float64 `json:"total_amount_usd"`
	TotalAmountCNY           float64 `json:"total_amount_cny"`
	TotalPromptTokens        int     `json:"total_prompt_tokens"`
	TotalCompletionTokens    int     `json:"total_completion_tokens"`
	TotalCacheReadTokens     int     `json:"total_cache_read_tokens"`
	TotalCacheCreationTokens int     `json:"total_cache_creation_tokens"`
}

type billSummaryPageDTO struct {
	Items    []billSummaryItemDTO `json:"items"`
	Total    int                  `json:"total"`
	Page     int                  `json:"page"`
	PageSize int                  `json:"page_size"`
	Summary  billSummaryTotalsDTO `json:"summary"`
	// Truncated 为 true 表示扫描到了行数上限，本期合计不完整。
	Truncated bool `json:"truncated"`
}

// buildBillSummaryPage converts an aggregation into one page of items plus
// full totals across every group (independent of paging). The last row of
// each period carries that period's totals for the subtotal row.
func buildBillSummaryPage(agg *billSummaryAgg, exchangeRate float64, page, pageSize int) billSummaryPageDTO {
	keys := agg.sortedKeys()
	var totals billSummaryTotalsDTO
	// A period's counts, tokens and discount come from its merged rows; its
	// amounts add up the same rounded row amounts as the totals, so a subtotal
	// always equals the sum of the rows shown above it.
	type periodTotal struct {
		row               billSummaryRow
		usd, cny, listUSD float64
	}
	periods := make(map[string]*periodTotal)
	for _, k := range keys {
		r := agg.rows[k]
		usd := roundBillFigure(float64(r.Quota) / common.QuotaPerUnit)
		cny := roundBillFigure(usd * exchangeRate)
		listUSD := roundBillFigure(r.ListQuota / common.QuotaPerUnit)
		totals.TotalAmountUSD += usd
		totals.TotalAmountCNY += cny
		totals.TotalBillingRecords += r.BillingRecords
		totals.TotalRequestCount += r.RequestCount
		totals.TotalListAmountUSD += listUSD
		totals.TotalPromptTokens += r.PromptTokens
		totals.TotalCompletionTokens += r.CompletionTokens
		totals.TotalCacheReadTokens += r.CacheReadTokens
		totals.TotalCacheCreationTokens += r.CacheCreationTokens
		period := periods[k.Day]
		if period == nil {
			period = &periodTotal{}
			periods[k.Day] = period
		}
		period.row.merge(r)
		period.usd += usd
		period.cny += cny
		period.listUSD += listUSD
	}
	totals.TotalAmountUSD = roundBillFigure(totals.TotalAmountUSD)
	totals.TotalAmountCNY = roundBillFigure(totals.TotalAmountCNY)
	totals.TotalListAmountUSD = roundBillFigure(totals.TotalListAmountUSD)

	start := min(max((page-1)*pageSize, 0), len(keys))
	end := min(start+pageSize, len(keys))
	items := make([]billSummaryItemDTO, 0, end-start)
	for i := start; i < end; i++ {
		k := keys[i]
		r := agg.rows[k]
		usd := roundBillFigure(float64(r.Quota) / common.QuotaPerUnit)
		item := billSummaryItemDTO{
			Date:                billPeriodLabel(k.Day, agg.granularity),
			Username:            k.Username,
			TokenName:           k.TokenName,
			ModelName:           k.ModelName,
			BillingRecords:      r.BillingRecords,
			RequestCount:        r.RequestCount,
			ListAmountUSD:       roundBillFigure(r.ListQuota / common.QuotaPerUnit),
			AmountUSD:           usd,
			ExchangeRate:        exchangeRate,
			AmountCNY:           roundBillFigure(usd * exchangeRate),
			PromptTokens:        r.PromptTokens,
			CompletionTokens:    r.CompletionTokens,
			CacheReadTokens:     r.CacheReadTokens,
			CacheCreationTokens: r.CacheCreationTokens,
			DiscountRatio:       billDiscountRatio(r.Quota, r.ListQuota),
			RatioSource:         r.ratios.source(),
		}
		if !agg.mergeChannel {
			channelId := k.ChannelId
			item.ChannelId = &channelId
		}
		if i == len(keys)-1 || keys[i+1].Day != k.Day {
			period := periods[k.Day]
			item.BucketEnd = true
			item.BucketTotal = &billSummaryBucketDTO{
				RequestCount:        period.row.RequestCount,
				PromptTokens:        period.row.PromptTokens,
				CompletionTokens:    period.row.CompletionTokens,
				CacheReadTokens:     period.row.CacheReadTokens,
				CacheCreationTokens: period.row.CacheCreationTokens,
				ListAmountUSD:       roundBillFigure(period.listUSD),
				AmountUSD:           roundBillFigure(period.usd),
				AmountCNY:           roundBillFigure(period.cny),
				DiscountRatio:       billDiscountRatio(period.row.Quota, period.row.ListQuota),
			}
		}
		items = append(items, item)
	}
	return billSummaryPageDTO{Items: items, Total: len(keys), Page: page, PageSize: pageSize, Summary: totals}
}

func parseBillSummaryPaging(c *gin.Context) (page, pageSize int) {
	page, _ = strconv.Atoi(c.Query("p"))
	if page < 1 {
		page = 1
	}
	pageSize, _ = strconv.Atoi(c.Query("page_size"))
	if pageSize < 1 {
		pageSize = 20
	}
	if pageSize > 100 {
		pageSize = 100
	}
	return page, pageSize
}

func billSummaryRate(c *gin.Context) float64 {
	rate := operation_setting.USDExchangeRate
	if raw := strings.TrimSpace(c.Query("exchange_rate")); raw != "" {
		if v, err := strconv.ParseFloat(raw, 64); err == nil && v > 0 {
			rate = v
		}
	}
	return rate
}

// QueryBillSummaryAll — admin; filters by user_id (or the legacy username) and channel.
func QueryBillSummaryAll(c *gin.Context) {
	start, _ := strconv.ParseInt(c.Query("start_timestamp"), 10, 64)
	end, _ := strconv.ParseInt(c.Query("end_timestamp"), 10, 64)
	channel, _ := strconv.Atoi(c.Query("channel"))
	userId, _ := strconv.Atoi(c.Query("user_id"))
	page, pageSize := parseBillSummaryPaging(c)
	rate := billSummaryRate(c)

	agg := newBillSummaryAgg()
	agg.granularity = normalizeBillGranularity(c.Query("granularity"))
	agg.external = c.Query("bill_mode") == "external"
	truncated, err := model.GetAllLogsForExport(model.LogTypeUnknown, start, end,
		c.Query("model_name"), c.Query("username"), userId, c.Query("token_name"),
		channel, c.Query("group"), "", billQueryMaxRows, func(batch []*model.Log) error {
			agg.addBatch(batch)
			return nil
		})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	summary := buildBillSummaryPage(agg, rate, page, pageSize)
	summary.Truncated = truncated
	common.ApiSuccess(c, summary)
}

// QueryBillSummarySelf — normal user, locked to self; ignores username/channel.
func QueryBillSummarySelf(c *gin.Context) {
	if !common.LogExportEnabled {
		c.JSON(http.StatusForbidden, gin.H{"success": false, "message": "导出功能已关闭"})
		return
	}
	userId := c.GetInt("id")
	start, _ := strconv.ParseInt(c.Query("start_timestamp"), 10, 64)
	end, _ := strconv.ParseInt(c.Query("end_timestamp"), 10, 64)
	page, pageSize := parseBillSummaryPaging(c)
	rate := billSummaryRate(c)

	agg := newBillSummaryAgg()
	agg.granularity = normalizeBillGranularity(c.Query("granularity"))
	agg.external = c.Query("bill_mode") == "external"
	agg.mergeChannel = true
	truncated, err := model.GetUserLogsForExport(userId, model.LogTypeUnknown, start, end,
		c.Query("model_name"), c.Query("token_name"), c.Query("group"), "", billQueryMaxRows,
		func(batch []*model.Log) error {
			agg.addBatch(batch)
			return nil
		})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	summary := buildBillSummaryPage(agg, rate, page, pageSize)
	summary.Truncated = truncated
	common.ApiSuccess(c, summary)
}
