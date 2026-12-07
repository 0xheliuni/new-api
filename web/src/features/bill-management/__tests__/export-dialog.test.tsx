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
import { toast } from 'sonner'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { ok, renderBillPage, requestParams } from './bill-page-harness'

const start = new Date(2026, 10, 30).getTime()
const end = new Date(2026, 11, 6, 23, 59, 59, 999).getTime()
const path = `/bill-management/?tab=detail&userId=2&model=gpt&unit=week&startTime=${start}&endTime=${end}`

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
  return url.startsWith('/api/log/bill/export') ? 'xlsx' : emptySummary
}

beforeEach(() => {
  // jsdom 没有 Blob URL 和下载导航，只拦这两个浏览器边界。
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: vi.fn(() => 'blob:bill'),
  })
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    value: vi.fn(),
  })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
    () => undefined
  )
})

afterEach(() => {
  // 先卸载再还原、清状态：挂着的页面会在登录状态清空后改用自助接口真实发请求，
  // 迟到的 401 处理会在下一个用例里清掉登录状态。
  cleanup()
  Reflect.deleteProperty(URL, 'createObjectURL')
  Reflect.deleteProperty(URL, 'revokeObjectURL')
  vi.restoreAllMocks()
  useAuthStore.getState().auth.reset()
})

it('exporting sends the current filters with the chosen detail options', async () => {
  const { get } = await renderBillPage({ role: ROLE.ADMIN, path, respond })

  await userEvent.click(
    await screen.findByRole('button', { name: 'Export Summary Bill' })
  )
  await userEvent.click(
    await screen.findByRole('switch', { name: 'Include daily detail' })
  )
  await userEvent.click(screen.getByRole('button', { name: 'Export' }))

  await waitFor(() =>
    expect(requestParams(get, '/api/log/bill/export').get('with_detail')).toBe(
      '1'
    )
  )
  const params = requestParams(get, '/api/log/bill/export')
  expect(params.get('user_id')).toBe('2')
  expect(params.get('model_name')).toBe('gpt')
  expect(params.get('granularity')).toBe('week')
  expect(params.get('bill_mode')).toBe('internal')
  expect(params.get('detail_split_model')).toBe('0')
  expect(params.get('start_timestamp')).toBe(String(start / 1000))
})

it('a truncated export warns to narrow the time range', async () => {
  const warning = vi.spyOn(toast, 'warning')
  await renderBillPage({
    role: ROLE.ADMIN,
    path,
    respond,
    headers: (url): Record<string, string> =>
      url.startsWith('/api/log/bill/export')
        ? { 'x-export-truncated': '1' }
        : {},
  })

  await userEvent.click(
    await screen.findByRole('button', { name: 'Export Summary Bill' })
  )
  await userEvent.click(screen.getByRole('button', { name: 'Export' }))

  await waitFor(() =>
    expect(warning).toHaveBeenCalledWith(
      'Export truncated, please narrow the time range'
    )
  )
})
