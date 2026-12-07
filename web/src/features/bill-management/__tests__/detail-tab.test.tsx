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
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import type { BillPeriodTotal, BillSummaryItem } from '../api'
import { ok, renderBillPage, requestParams } from './bill-page-harness'

const zeroTotal: BillPeriodTotal = {
  request_count: 0,
  prompt_tokens: 0,
  completion_tokens: 0,
  cache_read_tokens: 0,
  cache_creation_tokens: 0,
  list_amount_usd: 0,
  amount_usd: 0,
  amount_cny: 0,
  discount_ratio: null,
}

function item(overrides: Partial<BillSummaryItem>): BillSummaryItem {
  return {
    ...zeroTotal,
    date: '2026-12-02',
    username: 'alice',
    token_name: 'tk',
    model_name: 'model-a',
    billing_records: 1,
    exchange_rate: 6.8,
    ratio_source: 'group',
    ...overrides,
  }
}

function summaryPage(items: BillSummaryItem[]) {
  return ok({
    items,
    total: items.length,
    page: 1,
    page_size: 20,
    summary: {
      total_billing_records: 0,
      total_request_count: 3,
      total_list_amount_usd: 0,
      total_amount_usd: 1.5,
      total_amount_cny: 10.2,
      total_prompt_tokens: 0,
      total_completion_tokens: 0,
      total_cache_read_tokens: 0,
      total_cache_creation_tokens: 0,
    },
  })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 2, 10, 30))
})

afterEach(() => {
  // 先卸载再还原、清状态：挂着的页面会在登录状态清空后改用自助接口真实发请求。
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  useAuthStore.getState().auth.reset()
})

it('the detail bill asks for today by day, merged across tokens and channels, at the 6.8 rate', async () => {
  const { get } = await renderBillPage({
    role: ROLE.ADMIN,
    path: '/bill-management/?tab=detail',
    respond: () => summaryPage([]),
  })

  await waitFor(() =>
    expect(requestParams(get, '/api/log/bill/summary').get('granularity')).toBe(
      'day'
    )
  )
  const params = requestParams(get, '/api/log/bill/summary')
  expect(params.get('bill_mode')).toBe('external')
  expect(params.get('exchange_rate')).toBe('6.8')
  expect(params.get('start_timestamp')).toBe(
    String(new Date(2026, 11, 2).getTime() / 1000)
  )
  expect(params.get('end_timestamp')).toBe(
    String(new Date(2026, 11, 2, 23, 59, 59).getTime() / 1000)
  )
})

it('the last row of a period is followed by that period subtotal', async () => {
  await renderBillPage({
    role: ROLE.ADMIN,
    path: '/bill-management/?tab=detail',
    respond: () =>
      summaryPage([
        item({ model_name: 'model-a', amount_usd: 1 }),
        item({
          model_name: 'model-b',
          amount_usd: 2,
          bucket_end: true,
          bucket_total: { ...zeroTotal, amount_usd: 3, request_count: 5 },
        }),
      ]),
  })

  const subtotal = (await screen.findByText('Subtotal · 2026-12-02')).closest(
    'tr'
  )
  expect(subtotal).toHaveTextContent('$3')
  expect(subtotal?.previousElementSibling).toHaveTextContent('model-b')
})

it('splitting by token and channel asks for the internal bill and shows both columns', async () => {
  const { get } = await renderBillPage({
    role: ROLE.ADMIN,
    path: '/bill-management/?tab=detail',
    respond: () => summaryPage([item({ channel_id: 7 })]),
  })
  await screen.findByText('model-a')
  expect(
    screen.queryByRole('columnheader', { name: 'Token Name' })
  ).not.toBeInTheDocument()

  await userEvent.click(
    screen.getByRole('switch', { name: 'Split by token and channel' })
  )

  expect(
    await screen.findByRole('columnheader', { name: 'Token Name' })
  ).toBeInTheDocument()
  expect(
    screen.getByRole('columnheader', { name: 'Channel ID' })
  ).toBeInTheDocument()
  expect(requestParams(get, '/api/log/bill/summary').get('bill_mode')).toBe(
    'internal'
  )
})

it('a customer can split by token but never sees channels or sends a customer filter', async () => {
  const { get } = await renderBillPage({
    role: ROLE.USER,
    path: '/bill-management/?tab=detail&userId=9',
    respond: () => summaryPage([item({})]),
  })
  await screen.findByText('model-a')

  await userEvent.click(screen.getByRole('switch', { name: 'Split by token' }))

  expect(
    await screen.findByRole('columnheader', { name: 'Token Name' })
  ).toBeInTheDocument()
  expect(
    screen.queryByRole('columnheader', { name: 'Channel ID' })
  ).not.toBeInTheDocument()
  expect(
    screen.queryByRole('columnheader', { name: 'Customer' })
  ).not.toBeInTheDocument()
  const params = requestParams(get, '/api/log/self/bill/summary')
  expect(params.get('bill_mode')).toBe('internal')
  expect(params.has('user_id')).toBe(false)
})
