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
import { cleanup, screen } from '@testing-library/react'
import i18next from 'i18next'
import { afterEach, expect, it, vi } from 'vitest'

import enLocale from '@/i18n/locales/en.json'
import frLocale from '@/i18n/locales/fr.json'
import ruLocale from '@/i18n/locales/ru.json'
import viLocale from '@/i18n/locales/vi.json'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { ok, renderBillPage } from './bill-page-harness'

const summary = ok({
  items: [
    {
      date: '2026-12-01',
      username: 'alice',
      channel_id: 7,
      token_name: 'demo-token',
      model_name: 'gpt-4o-mini',
      billing_records: 1,
      request_count: 1,
      list_amount_usd: 0.5,
      amount_usd: 0.4,
      exchange_rate: 6.8,
      amount_cny: 2.72,
      prompt_tokens: 1200,
      completion_tokens: 345,
      cache_read_tokens: 100,
      cache_creation_tokens: 0,
      discount_ratio: 0.8,
      ratio_source: 'mixed',
      bucket_end: true,
      bucket_total: {
        request_count: 1,
        prompt_tokens: 1200,
        completion_tokens: 345,
        cache_read_tokens: 100,
        cache_creation_tokens: 0,
        list_amount_usd: 0.5,
        amount_usd: 0.4,
        amount_cny: 2.72,
        discount_ratio: 0.8,
      },
    },
  ],
  total: 1,
  page: 1,
  page_size: 20,
  summary: {
    total_billing_records: 1,
    total_request_count: 1,
    total_list_amount_usd: 0.5,
    total_amount_usd: 0.4,
    total_amount_cny: 2.72,
    total_prompt_tokens: 1200,
    total_completion_tokens: 345,
    total_cache_read_tokens: 100,
    total_cache_creation_tokens: 0,
  },
})

const statement = ok({
  customer: { id: 2, username: 'customer', display_name: 'Customer Co' },
  account: {
    user_id: 2,
    settlement_type: 'credit',
    credit_limit_usd: 1000,
    start_at: 1764604800,
    updated_at: 1,
  },
  totals: {
    as_of: 1764691199,
    payable_usd: 306,
    paid_usd: 100,
    pending_usd: 206,
    remaining_usd: 794,
    payable_cny: 2080.8,
    paid_cny: 680,
    pending_cny: 1400.8,
    remaining_cny: 5399.2,
  },
  period: {
    total: {
      request_count: 2,
      prompt_tokens: 10,
      completion_tokens: 5,
      list_amount_usd: 280,
      amount_usd: 206,
      amount_cny: 1400.8,
      discount_ratio: 0.735714,
      ratio_source: 'mixed',
    },
    models: [
      {
        model_name: 'm-b',
        request_count: 1,
        prompt_tokens: 5,
        completion_tokens: 2,
        list_amount_usd: 180,
        amount_usd: 126,
        amount_cny: 856.8,
        discount_ratio: 0.7,
        ratio_source: 'dedicated',
      },
      {
        model_name: 'm-a',
        request_count: 1,
        prompt_tokens: 5,
        completion_tokens: 3,
        list_amount_usd: 100,
        amount_usd: 80,
        amount_cny: 544,
        discount_ratio: 0.8,
        ratio_source: 'group',
      },
    ],
  },
  payments: [
    {
      id: 1,
      amount_usd: 100,
      paid_at: 1764601200,
      note: 'wire',
      operator: 'operator',
    },
  ],
  exchange_rate: 6.8,
  truncated: false,
})

afterEach(async () => {
  // 先卸载再还原、清状态：挂着的页面会在登录状态清空后改用自助接口真实发请求。
  cleanup()
  vi.restoreAllMocks()
  useAuthStore.getState().auth.reset()
  await i18next.changeLanguage('en')
})

it.each([
  ['en', enLocale],
  ['fr', frLocale],
  ['ru', ruLocale],
  ['vi', viLocale],
])(
  'with the %s interface language the detail bill shows no Chinese text',
  async (lng, resource) => {
    i18next.addResourceBundle(
      lng,
      'translation',
      resource.translation,
      true,
      true
    )
    await i18next.changeLanguage(lng)

    await renderBillPage({
      role: ROLE.ADMIN,
      path: '/bill-management/?tab=detail',
      respond: () => summary,
    })
    await screen.findByText('gpt-4o-mini')

    expect(document.body.textContent).not.toMatch(/\p{Script=Han}/u)
  }
)

it.each([
  ['en', enLocale],
  ['fr', frLocale],
  ['ru', ruLocale],
  ['vi', viLocale],
])(
  'with the %s interface language the summary bill shows no Chinese text',
  async (lng, resource) => {
    i18next.addResourceBundle(
      lng,
      'translation',
      resource.translation,
      true,
      true
    )
    await i18next.changeLanguage(lng)

    await renderBillPage({
      role: ROLE.ADMIN,
      path: '/bill-management/?userId=2',
      respond: () => statement,
    })
    await screen.findByText('m-b')

    expect(document.body.textContent).not.toMatch(/\p{Script=Han}/u)
  }
)
