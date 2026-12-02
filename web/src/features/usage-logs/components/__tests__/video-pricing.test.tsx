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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { createInstance, type i18n as I18n } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { afterEach, expect, test } from 'vitest'

import frLocale from '@/i18n/locales/fr.json'
import ruLocale from '@/i18n/locales/ru.json'
import viLocale from '@/i18n/locales/vi.json'

import type { UsageLog } from '../../data/schema'
import type { LogOtherData } from '../../types'
import { DetailsDialog } from '../dialogs/details-dialog'

const queryClients: QueryClient[] = []

afterEach(() => {
  queryClients.splice(0).forEach((client) => client.clear())
})

function renderDetails(other: LogOtherData, i18n?: I18n) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  queryClients.push(queryClient)
  const freshAt = Date.now() + 60_000
  queryClient.setQueryData(['status'], {}, { updatedAt: freshAt })
  queryClient.setQueryData(
    ['pricing'],
    { data: [], vendors: [] },
    { updatedAt: freshAt }
  )
  const log: UsageLog = {
    id: 1,
    user_id: 1,
    created_at: 1,
    type: 2,
    content: '',
    username: 'user',
    token_name: 'token',
    model_name: 'dreamina-seedance-2-5-260628',
    quota: 277200,
    prompt_tokens: 0,
    completion_tokens: 100000,
    use_time: 0,
    is_stream: false,
    channel: 1,
    channel_name: '',
    token_id: 1,
    group: 'default',
    ip: '',
    other: JSON.stringify(other),
    request_id: 'req-1',
    upstream_request_id: '',
  }
  const dialog = (
    <QueryClientProvider client={queryClient}>
      <DetailsDialog
        log={log}
        isAdmin={false}
        isRoot={false}
        open
        onOpenChange={() => undefined}
      />
    </QueryClientProvider>
  )
  render(
    i18n ? <I18nextProvider i18n={i18n}>{dialog}</I18nextProvider> : dialog
  )
}

function rowValue(label: string): string | null {
  return screen.getByText(label).nextElementSibling?.textContent ?? null
}

const discountedVideo: LogOtherData = {
  video_resolution_tier: '1080p',
  video_has_input: false,
  video_unit_price: 7.7,
  video_promo_factor: 0.72,
  video_net_unit_price: 5.544,
  video_promo_start_at: 1764518400,
  video_promo_end_at: 1767196799,
  video_tokens: 100000,
  group_ratio: 1,
  actual_quota: 277200,
}

test('a discounted video log shows the list price, the discount and the net price it was billed at', () => {
  renderDetails(discountedVideo)

  expect(screen.getByText('Video Pricing')).toBeVisible()
  expect(rowValue('Resolution Tier')).toBe('1080p')
  expect(rowValue('List Unit Price')).toMatch(/7\.7/)
  expect(rowValue('Promo Discount')).toBe('0.7200x (28% off)')
  expect(rowValue('Net Unit Price')).toMatch(/5\.544/)
  expect(rowValue('Promo Window')).toMatch(/ ~ /)
  expect(rowValue('Billing Formula')).toMatch(/5\.544.*100,000/)
})

test('a full-price video log shows its list price without discount rows', () => {
  renderDetails({
    ...discountedVideo,
    video_promo_factor: 1,
    video_net_unit_price: undefined,
    video_promo_start_at: undefined,
    video_promo_end_at: undefined,
  })

  expect(rowValue('List Unit Price')).toMatch(/7\.7/)
  expect(screen.queryByText('Promo Discount')).not.toBeInTheDocument()
  expect(screen.queryByText('Net Unit Price')).not.toBeInTheDocument()
  expect(screen.queryByText('Promo Window')).not.toBeInTheDocument()
})

test('a log without a video unit price has no video pricing section', () => {
  renderDetails({ group_ratio: 1 })

  expect(screen.queryByText('Video Pricing')).not.toBeInTheDocument()
})

test.each([
  ['fr', frLocale],
  ['ru', ruLocale],
  ['vi', viLocale],
])(
  'with the %s interface language the video pricing section shows no Chinese text',
  async (lng, resource) => {
    const i18n = createInstance()
    await i18n.use(initReactI18next).init({
      lng,
      fallbackLng: false,
      nsSeparator: false,
      resources: { [lng]: resource },
      interpolation: { escapeValue: false },
    })
    renderDetails(discountedVideo, i18n)

    const section = screen.getByText(i18n.t('Video Pricing')).parentElement
    expect(section?.textContent).toMatch(/7\.7/)
    expect(section?.textContent).not.toMatch(/\p{Script=Han}/u)
  }
)
