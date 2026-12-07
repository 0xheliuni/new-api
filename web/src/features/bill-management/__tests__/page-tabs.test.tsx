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
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { ok, renderBillPage, requestParams } from './bill-page-harness'

afterEach(() => {
  vi.restoreAllMocks()
  useAuthStore.getState().auth.reset()
})

it('switching to the detail bill keeps the filters and starts from the first page', async () => {
  const empty = {
    request_count: 0,
    prompt_tokens: 0,
    completion_tokens: 0,
    list_amount_usd: 0,
    amount_usd: 0,
    amount_cny: 0,
    discount_ratio: null,
    ratio_source: '',
  }
  const { get } = await renderBillPage({
    role: ROLE.ADMIN,
    path: '/bill-management/?userId=2&model=gpt&page=3',
    respond: (url) =>
      url.startsWith('/api/log/bill/summary')
        ? ok({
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
        : ok({
            customer: { id: 2, username: 'customer', display_name: '' },
            account: null,
            totals: null,
            period: { total: empty, models: [] },
            payments: [],
            exchange_rate: 6.8,
          }),
  })
  await waitFor(() =>
    expect(requestParams(get, '/api/log/bill/statement').get('user_id')).toBe(
      '2'
    )
  )

  await userEvent.click(screen.getByRole('tab', { name: 'Detail bill' }))

  await waitFor(() =>
    expect(requestParams(get, '/api/log/bill/summary').get('user_id')).toBe('2')
  )
  const params = requestParams(get, '/api/log/bill/summary')
  expect(params.get('model_name')).toBe('gpt')
  expect(params.get('p')).toBe('1')
})
