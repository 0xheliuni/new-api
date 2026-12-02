package controller

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestBuildBillSummaryPage_PagingAndTotals(t *testing.T) {
	agg := newBillSummaryAgg()
	// 3 distinct groups (same day, different model) so ordering is deterministic.
	mk := func(model string, quota, p, c, cr, cc int) {
		agg.rows[billSummaryKey{Day: "2026-06-01", Username: "alice", ChannelId: 3, TokenName: "tk", ModelName: model}] =
			&billSummaryRow{Quota: quota, PromptTokens: p, CompletionTokens: c, CacheReadTokens: cr, CacheCreationTokens: cc}
	}
	mk("a-model", 1000, 10, 5, 4, 2)
	mk("b-model", 500, 2, 1, 1, 0)
	mk("c-model", 250, 1, 1, 0, 0)

	// page 1, size 2 -> first two by sort (Day, user, channel, model ASC): a-model, b-model
	page := buildBillSummaryPage(agg, 7.3, 1, 2)
	if page.Total != 3 {
		t.Fatalf("total = %d, want 3", page.Total)
	}
	if len(page.Items) != 2 {
		t.Fatalf("items = %d, want 2", len(page.Items))
	}
	if page.Items[0].ModelName != "a-model" || page.Items[1].ModelName != "b-model" {
		t.Fatalf("unexpected page-1 order: %+v", page.Items)
	}
	// per-row money
	wantUSD := roundTo6(1000 / common.QuotaPerUnit)
	if page.Items[0].AmountUSD != wantUSD {
		t.Fatalf("row USD = %v, want %v", page.Items[0].AmountUSD, wantUSD)
	}
	if page.Items[0].AmountCNY != roundTo6(wantUSD*7.3) {
		t.Fatalf("row CNY = %v", page.Items[0].AmountCNY)
	}
	if page.Items[0].ExchangeRate != 7.3 {
		t.Fatalf("rate = %v, want 7.3", page.Items[0].ExchangeRate)
	}
	// full totals over ALL 3 groups, independent of paging
	wantTotUSD := roundTo6((1000 + 500 + 250) / common.QuotaPerUnit)
	if page.Summary.TotalAmountUSD != wantTotUSD {
		t.Fatalf("total USD = %v, want %v", page.Summary.TotalAmountUSD, wantTotUSD)
	}
	if page.Summary.TotalPromptTokens != 13 || page.Summary.TotalCompletionTokens != 7 {
		t.Fatalf("token totals wrong: %+v", page.Summary)
	}
	if page.Summary.TotalCacheReadTokens != 5 || page.Summary.TotalCacheCreationTokens != 2 {
		t.Fatalf("cache totals wrong: %+v", page.Summary)
	}

	// page 2, size 2 -> only c-model
	page2 := buildBillSummaryPage(agg, 7.3, 2, 2)
	if len(page2.Items) != 1 || page2.Items[0].ModelName != "c-model" {
		t.Fatalf("page 2 wrong: %+v", page2.Items)
	}

	// page beyond range -> empty items, total still 3
	page3 := buildBillSummaryPage(agg, 7.3, 9, 2)
	if len(page3.Items) != 0 || page3.Total != 3 {
		t.Fatalf("page 3 wrong: len=%d total=%d", len(page3.Items), page3.Total)
	}
}

// 计费记录/请求数/刊例价金额透出到查询 DTO（settle 补扣行不计请求数）。
func TestBuildBillSummaryPage_CountsAndListAmount(t *testing.T) {
	agg := newBillSummaryAgg()
	agg.addBatch([]*model.Log{
		{Type: model.LogTypeConsume, CreatedAt: tsOn("2026-06-01", 10), Username: "a", ChannelId: 1, TokenName: "tk", ModelName: "m",
			Quota: 1000, PromptTokens: 10, Other: `{"model_ratio":10,"group_ratio":0.5}`},
		{Type: model.LogTypeConsume, CreatedAt: tsOn("2026-06-01", 11), Username: "a", ChannelId: 1, TokenName: "tk", ModelName: "m",
			Quota: 200, Other: `{"billing_stage":"settle","group_ratio":0.5}`},
	})
	page := buildBillSummaryPage(agg, 7.3, 1, 20)
	if len(page.Items) != 1 {
		t.Fatalf("items = %d, want 1", len(page.Items))
	}
	it := page.Items[0]
	if it.BillingRecords != 2 || it.RequestCount != 1 {
		t.Fatalf("item counts = %d/%d, want 2/1", it.BillingRecords, it.RequestCount)
	}
	if it.ListAmountUSD != 0.0048 { // (2000+400)/500000
		t.Fatalf("item list amount = %v, want 0.0048", it.ListAmountUSD)
	}
	if page.Summary.TotalBillingRecords != 2 || page.Summary.TotalRequestCount != 1 || page.Summary.TotalListAmountUSD != 0.0048 {
		t.Fatalf("summary = %+v", page.Summary)
	}
}

// billQueryContext 组装一次账单 GET 调用；需要登录身份的用例自行 c.Set("id", ...)。
func billQueryContext(target string) (*gin.Context, *httptest.ResponseRecorder) {
	gin.SetMode(gin.TestMode)
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest(http.MethodGet, target, nil)
	return c, rec
}

// 每个时段的最后一行带该时段合计（时段跨页时，小计落在时段结束的那一页）；折扣 = 应付 ÷ 刊例。
func TestBuildBillSummaryPageMarksTheEndOfEachPeriod(t *testing.T) {
	agg := newBillSummaryAgg()
	agg.addBatch([]*model.Log{
		{Type: model.LogTypeConsume, CreatedAt: tsOn("2026-06-02", 10), Username: "alice", ChannelId: 1, ModelName: "a", Quota: 800, PromptTokens: 10, Other: `{"group_ratio":0.8}`},
		{Type: model.LogTypeConsume, CreatedAt: tsOn("2026-06-02", 11), Username: "alice", ChannelId: 1, ModelName: "b", Quota: 700, PromptTokens: 5, Other: `{"group_ratio":1,"user_group_ratio":0.7}`},
		{Type: model.LogTypeConsume, CreatedAt: tsOn("2026-06-01", 10), Username: "alice", ChannelId: 1, ModelName: "a", Quota: 400, Other: `{"group_ratio":0.8}`},
	})

	first := buildBillSummaryPage(agg, 7, 1, 1)
	require.Len(t, first.Items, 1)
	row := first.Items[0]
	assert.Equal(t, "a", row.ModelName)
	assert.False(t, row.BucketEnd)
	assert.Nil(t, row.BucketTotal)
	require.NotNil(t, row.DiscountRatio)
	assert.Equal(t, 0.8, *row.DiscountRatio)
	assert.Equal(t, billRatioSourceGroup, row.RatioSource)
	require.NotNil(t, row.ChannelId)
	assert.Equal(t, 1, *row.ChannelId)

	second := buildBillSummaryPage(agg, 7, 2, 1)
	require.Len(t, second.Items, 1)
	end := second.Items[0]
	assert.Equal(t, "b", end.ModelName)
	assert.Equal(t, billRatioSourceDedicated, end.RatioSource)
	assert.True(t, end.BucketEnd)
	require.NotNil(t, end.BucketTotal)
	assert.Equal(t, 15, end.BucketTotal.PromptTokens)
	assert.Equal(t, roundTo6(1500/common.QuotaPerUnit), end.BucketTotal.AmountUSD)
	assert.Equal(t, roundTo6(2000/common.QuotaPerUnit), end.BucketTotal.ListAmountUSD)
	require.NotNil(t, end.BucketTotal.DiscountRatio)
	assert.Equal(t, 0.75, *end.BucketTotal.DiscountRatio)

	third := buildBillSummaryPage(agg, 7, 3, 1)
	require.Len(t, third.Items, 1)
	assert.True(t, third.Items[0].BucketEnd)
}

// 客户本人的明细不输出渠道号。
func TestBuildBillSummaryPageHidesTheChannelForSelf(t *testing.T) {
	agg := newBillSummaryAgg()
	agg.mergeChannel = true
	agg.addBatch([]*model.Log{
		{Type: model.LogTypeConsume, CreatedAt: tsOn("2026-06-01", 10), Username: "alice", ChannelId: 9, TokenName: "tk", ModelName: "m", Quota: 100},
	})
	page := buildBillSummaryPage(agg, 7, 1, 20)
	require.Len(t, page.Items, 1)
	assert.Nil(t, page.Items[0].ChannelId)
	body, err := common.Marshal(page)
	require.NoError(t, err)
	assert.NotContains(t, string(body), "channel_id")
}

// 管理员按 user_id 查明细；bill_mode=external 合并令牌和渠道。
func TestQueryBillSummaryAllFiltersByUserId(t *testing.T) {
	costIntegrationDB(t)
	ts := tsOn("2026-06-01", 10)
	for _, log := range []*model.Log{
		{UserId: 2, Username: "alice", Type: model.LogTypeConsume, CreatedAt: ts, ChannelId: 1, TokenName: "tk1", ModelName: "m", Quota: 100, Other: `{"group_ratio":1}`},
		{UserId: 2, Username: "alice", Type: model.LogTypeConsume, CreatedAt: ts + 60, ChannelId: 2, TokenName: "tk2", ModelName: "m", Quota: 200, Other: `{"group_ratio":1}`},
		{UserId: 3, Username: "bob", Type: model.LogTypeConsume, CreatedAt: ts, ChannelId: 1, TokenName: "tk1", ModelName: "m", Quota: 400, Other: `{"group_ratio":1}`},
	} {
		require.NoError(t, model.LOG_DB.Create(log).Error)
	}

	c, rec := billQueryContext("/api/log/bill/summary?user_id=2&bill_mode=external&exchange_rate=7")
	QueryBillSummaryAll(c)

	var resp struct {
		Success bool               `json:"success"`
		Data    billSummaryPageDTO `json:"data"`
	}
	require.NoError(t, common.Unmarshal(rec.Body.Bytes(), &resp))
	require.True(t, resp.Success, rec.Body.String())
	require.Len(t, resp.Data.Items, 1)
	assert.Equal(t, "alice", resp.Data.Items[0].Username)
	assert.Equal(t, roundTo6(300/common.QuotaPerUnit), resp.Data.Items[0].AmountUSD)
	assert.Empty(t, resp.Data.Items[0].TokenName)
}
