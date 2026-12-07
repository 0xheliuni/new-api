/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import type { BillUnit } from './lib/period'
import type { BillQueryParams } from './lib/search'

interface ApiEnvelope<T> {
  success: boolean
  message?: string
  data: T
}

export type SettlementType = 'credit' | 'prepaid'
export type RatioSource = '' | 'group' | 'dedicated' | 'mixed'

export interface BillSummaryParams extends BillQueryParams {
  granularity: BillUnit
  bill_mode: 'internal' | 'external'
}

export interface BillExportParams extends BillSummaryParams {
  with_detail: 0 | 1
  detail_split_model: 0 | 1
}

export interface BillPeriodTotal {
  request_count: number
  prompt_tokens: number
  completion_tokens: number
  cache_read_tokens: number
  cache_creation_tokens: number
  list_amount_usd: number
  amount_usd: number
  amount_cny: number
  discount_ratio: number | null
}

export interface BillSummaryItem {
  date: string
  username: string
  /** 客户本人的账单不带渠道。 */
  channel_id?: number
  token_name: string
  model_name: string
  billing_records: number
  request_count: number
  list_amount_usd: number
  amount_usd: number
  exchange_rate: number
  amount_cny: number
  prompt_tokens: number
  completion_tokens: number
  cache_read_tokens: number
  cache_creation_tokens: number
  discount_ratio: number | null
  ratio_source: RatioSource
  /** 时段（日/周/月）的最后一行，带该时段的合计。 */
  bucket_end?: boolean
  bucket_total?: BillPeriodTotal
}

export interface BillSummaryTotals {
  total_billing_records: number
  total_request_count: number
  total_list_amount_usd: number
  total_amount_usd: number
  total_amount_cny: number
  total_prompt_tokens: number
  total_completion_tokens: number
  total_cache_read_tokens: number
  total_cache_creation_tokens: number
}

export interface BillSummaryResponse {
  items: BillSummaryItem[]
  total: number
  page: number
  page_size: number
  summary: BillSummaryTotals
  /** 命中导出上限（默认 100 万行）时为 true，金额可能偏低。 */
  truncated: boolean
}

export interface BillCustomer {
  id: number
  username: string
  display_name: string
}

export interface CustomerAccount {
  user_id: number
  settlement_type: SettlementType
  credit_limit_usd: number
  start_at: number
  updated_at: number
}

/** 客户本人看到的收款只有日期和金额。 */
export interface CustomerPayment {
  id?: number
  amount_usd: number
  paid_at: number
  note?: string
  operator?: string
  updated_at?: number
}

export interface BillAccountTotals {
  as_of: number
  payable_usd: number
  paid_usd: number
  pending_usd: number
  remaining_usd: number
  payable_cny: number
  paid_cny: number
  pending_cny: number
  remaining_cny: number
}

export interface BillStatementLine {
  model_name?: string
  request_count: number
  prompt_tokens: number
  completion_tokens: number
  list_amount_usd: number
  amount_usd: number
  amount_cny: number
  discount_ratio: number | null
  ratio_source: RatioSource
}

export interface BillStatement {
  customer: BillCustomer
  account: CustomerAccount | null
  totals: BillAccountTotals | null
  period: { total: BillStatementLine; models: BillStatementLine[] }
  payments: CustomerPayment[]
  exchange_rate: number
  truncated: boolean
}

export interface BillCustomerRow {
  customer: BillCustomer
  settlement_type: SettlementType | ''
  credit_limit_usd: number
  period: BillStatementLine
  totals: BillAccountTotals | null
}

export interface BillCustomersResponse {
  items: BillCustomerRow[]
  total: number
  page: number
  page_size: number
  summary: BillStatementLine
  truncated: boolean
}

export interface BillingAccountView {
  account: CustomerAccount | null
  payments: CustomerPayment[]
}

export interface BillingAccountInput {
  settlement_type: SettlementType
  credit_limit: number
  start_at: number
}

export interface BillingPaymentInput {
  amount: number
  paid_at: number
  note: string
}

function toSearch(params: object): string {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.append(key, String(value))
    }
  })
  return search.toString()
}

async function getData<T>(url: string): Promise<T> {
  const res = await api.get(url)
  return requireServerSuccess(res.data as ApiEnvelope<T>).data
}

export function getBillSummary(
  params: BillSummaryParams,
  isAdmin: boolean,
  page: number,
  pageSize: number
): Promise<BillSummaryResponse> {
  const path = isAdmin ? '/api/log/bill/summary' : '/api/log/self/bill/summary'
  return getData(
    `${path}?${toSearch({ ...params, p: page, page_size: pageSize })}`
  )
}

export function getBillStatement(
  params: BillQueryParams,
  isAdmin: boolean
): Promise<BillStatement> {
  const path = isAdmin
    ? '/api/log/bill/statement'
    : '/api/log/self/bill/statement'
  return getData(`${path}?${toSearch(params)}`)
}

export function getBillCustomers(
  params: BillQueryParams,
  page: number,
  pageSize: number
): Promise<BillCustomersResponse> {
  return getData(
    `/api/log/bill/customers?${toSearch({ ...params, p: page, page_size: pageSize })}`
  )
}

export async function exportBillSummary(
  params: BillExportParams,
  isAdmin: boolean
): Promise<{ truncated: boolean }> {
  const path = isAdmin ? '/api/log/bill/export' : '/api/log/self/bill/export'
  const res = await api.get(`${path}?${toSearch(params)}`, {
    responseType: 'blob',
  })
  const truncated = res.headers['x-export-truncated'] === '1'
  const blob = new Blob([res.data], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `bill-summary-${Date.now()}.xlsx`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
  return { truncated }
}

export function getBillingAccount(userId: number): Promise<BillingAccountView> {
  return getData(`/api/user/${userId}/billing_account`)
}

export async function saveBillingAccount(
  userId: number,
  body: BillingAccountInput
): Promise<CustomerAccount> {
  const res = await api.put(`/api/user/${userId}/billing_account`, body)
  return requireServerSuccess(res.data as ApiEnvelope<CustomerAccount>).data
}

export async function createBillingPayment(
  userId: number,
  body: BillingPaymentInput
): Promise<CustomerPayment> {
  const res = await api.post(
    `/api/user/${userId}/billing_account/payments`,
    body
  )
  return requireServerSuccess(res.data as ApiEnvelope<CustomerPayment>).data
}

export async function updateBillingPayment(
  userId: number,
  paymentId: number,
  body: BillingPaymentInput
): Promise<CustomerPayment> {
  const res = await api.put(
    `/api/user/${userId}/billing_account/payments/${paymentId}`,
    body
  )
  return requireServerSuccess(res.data as ApiEnvelope<CustomerPayment>).data
}

export async function deleteBillingPayment(
  userId: number,
  paymentId: number
): Promise<void> {
  const res = await api.delete(
    `/api/user/${userId}/billing_account/payments/${paymentId}`
  )
  requireServerSuccess(res.data as ApiEnvelope<null>)
}
