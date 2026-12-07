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

import { ok, renderBillPage, requestParams } from './bill-page-harness'

const emptySummary = ok({
  items: [],
  total: 0,
  page: 1,
  page_size: 20,
  summary: {
    total_billing_records: 0,
    total_request_count: 0,
    total_list_amount_usd: 0,
    total_amount_usd: 0,
    total_amount_cny: 0,
    total_prompt_tokens: 0,
    total_completion_tokens: 0,
    total_cache_read_tokens: 0,
    total_cache_creation_tokens: 0,
  },
})

function respond(url: string) {
  if (url.startsWith('/api/user/')) {
    return ok({
      items: [
        {
          id: 9,
          username: 'alice',
          display_name: 'Alice',
          role: 1,
          status: 1,
          quota: 0,
          used_quota: 0,
          request_count: 0,
          group: 'default',
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
    })
  }
  return emptySummary
}

const seconds = (date: Date) => String(Math.floor(date.getTime() / 1000))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 2, 10, 30)) // 周三
})

afterEach(() => {
  // 先卸载再还原、清状态：挂着的页面会在登录状态清空后改用自助接口真实发请求。
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  useAuthStore.getState().auth.reset()
})

it('choosing the week unit queries this Monday-to-Sunday week by week', async () => {
  const { get } = await renderBillPage({
    role: ROLE.ADMIN,
    path: '/bill-management/?tab=detail',
    respond,
  })

  await userEvent.click(
    await screen.findByRole('combobox', { name: 'Granularity' })
  )
  await userEvent.click(await screen.findByRole('option', { name: 'By week' }))

  await waitFor(() =>
    expect(requestParams(get, '/api/log/bill/summary').get('granularity')).toBe(
      'week'
    )
  )
  const params = requestParams(get, '/api/log/bill/summary')
  expect(params.get('start_timestamp')).toBe(seconds(new Date(2026, 10, 30)))
  expect(params.get('end_timestamp')).toBe(
    seconds(new Date(2026, 11, 6, 23, 59, 59))
  )
})

it('the next-period button moves the range forward by one unit', async () => {
  const { get } = await renderBillPage({
    role: ROLE.ADMIN,
    path: '/bill-management/?tab=detail',
    respond,
  })

  await userEvent.click(
    await screen.findByRole('button', { name: 'Next period' })
  )

  await waitFor(() =>
    expect(
      requestParams(get, '/api/log/bill/summary').get('start_timestamp')
    ).toBe(seconds(new Date(2026, 11, 3)))
  )
})

it('picking a customer and searching filters the bill by that user ID', async () => {
  const { get } = await renderBillPage({
    role: ROLE.ADMIN,
    path: '/bill-management/?tab=detail',
    respond,
  })

  await userEvent.click(
    await screen.findByRole('combobox', { name: 'Customer' })
  )
  await userEvent.click(await screen.findByText('alice'))
  await userEvent.click(screen.getByRole('button', { name: 'Search' }))

  await waitFor(() =>
    expect(requestParams(get, '/api/log/bill/summary').get('user_id')).toBe('9')
  )
})

it('the exchange rate defaults to 6.8 and an edited rate is sent after searching', async () => {
  const { get } = await renderBillPage({
    role: ROLE.ADMIN,
    path: '/bill-management/?tab=detail',
    respond,
  })

  await userEvent.click(await screen.findByRole('button', { name: 'Expand' }))
  const rate = screen.getByRole('spinbutton', {
    name: 'Exchange rate (USD to CNY)',
  })
  expect(rate).toHaveValue(6.8)
  await userEvent.clear(rate)
  await userEvent.type(rate, '7.2')
  await userEvent.click(screen.getByRole('button', { name: 'Search' }))

  await waitFor(() =>
    expect(
      requestParams(get, '/api/log/bill/summary').get('exchange_rate')
    ).toBe('7.2')
  )
})

it('customers do not get the customer or channel filters', async () => {
  await renderBillPage({
    role: ROLE.USER,
    path: '/bill-management/?tab=detail',
    respond,
  })

  await screen.findByRole('combobox', { name: 'Granularity' })
  expect(
    screen.queryByRole('combobox', { name: 'Customer' })
  ).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Expand' }))
  expect(
    screen.queryByRole('textbox', { name: 'Channel ID' })
  ).not.toBeInTheDocument()
})
