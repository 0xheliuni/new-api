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
import { fireEvent, render, screen } from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { afterEach, expect, it, vi } from 'vitest'

import enLocale from '@/i18n/locales/en.json'
import frLocale from '@/i18n/locales/fr.json'
import ruLocale from '@/i18n/locales/ru.json'
import viLocale from '@/i18n/locales/vi.json'
import { api } from '@/lib/api'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import type { BillSummaryResponse } from '../api'
import { BillExportPage } from '../components/bill-export-page'

const summary: BillSummaryResponse = {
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
      amount_usd: 0.5,
      exchange_rate: 7.3,
      amount_cny: 3.65,
      prompt_tokens: 1200,
      completion_tokens: 345,
      cache_read_tokens: 100,
      cache_creation_tokens: 0,
    },
  ],
  total: 1,
  page: 1,
  page_size: 20,
  summary: {
    total_billing_records: 1,
    total_request_count: 1,
    total_list_amount_usd: 0.5,
    total_amount_usd: 0.5,
    total_amount_cny: 3.65,
    total_prompt_tokens: 1200,
    total_completion_tokens: 345,
    total_cache_read_tokens: 100,
    total_cache_creation_tokens: 0,
  },
}

afterEach(() => {
  useAuthStore.getState().auth.reset()
})

it.each([
  ['en', enLocale],
  ['fr', frLocale],
  ['ru', ruLocale],
  ['vi', viLocale],
])(
  'with the %s interface language the bill page and its query results show no Chinese text',
  async (lng, resource) => {
    const i18n = createInstance()
    await i18n.use(initReactI18next).init({
      lng,
      fallbackLng: false,
      nsSeparator: false,
      resources: { [lng]: resource },
      interpolation: { escapeValue: false },
    })
    useAuthStore.getState().auth.setUser({
      id: 1,
      username: 'root',
      role: ROLE.ADMIN,
    })
    vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, data: summary },
    })

    render(
      <I18nextProvider i18n={i18n}>
        <BillExportPage />
      </I18nextProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: i18n.t('Search') }))
    await screen.findByText('gpt-4o-mini')

    expect(document.body.textContent).not.toMatch(/\p{Script=Han}/u)
  }
)
