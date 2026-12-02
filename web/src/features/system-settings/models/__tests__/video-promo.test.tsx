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
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createInstance } from 'i18next'
import { createRef } from 'react'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { afterEach, expect, it, vi } from 'vitest'

import frLocale from '@/i18n/locales/fr.json'
import ruLocale from '@/i18n/locales/ru.json'
import viLocale from '@/i18n/locales/vi.json'
import { api } from '@/lib/api'

import {
  ModelRatioVisualEditor,
  type ModelRatioVisualEditorHandle,
} from '../model-ratio-visual-editor'
import { VideoPromoEditor } from '../video-promo-editor'

const SEEDANCE = 'dreamina-seedance-2-5-260628'
const DOUBAO = 'doubao-seedance-2-5-260628'
const UNDISCOUNTED = 'dreamina-seedance-2-0-260128'
const TEXT_MODEL = 'gpt-4.1-mini'

const storedPromos = {
  [SEEDANCE]: {
    factors: { '1080p': 0.72 },
    start_at: 1764518400,
    end_at: 1767196799,
  },
  [DOUBAO]: {
    factors: { '1080p': 0.8 },
    start_at: 1764518400,
    end_at: 1767196799,
  },
}

let client: QueryClient | undefined

afterEach(() => {
  client?.clear()
  localStorage.clear()
  vi.restoreAllMocks()
})

async function renderEditor() {
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/pricing') {
      return { data: { success: true, data: [], vendors: [] } }
    }
    if (url === '/api/option/video_promo_tiers') {
      return {
        data: {
          success: true,
          data: {
            [SEEDANCE]: ['base', '1080p'],
            [DOUBAO]: ['base', '1080p'],
            [UNDISCOUNTED]: ['base', '1080p', '4k'],
          },
        },
      }
    }
    return { data: { success: true, data: {} } }
  })
  const names = [SEEDANCE, UNDISCOUNTED, TEXT_MODEL]
  const billingMode = JSON.stringify(
    Object.fromEntries(names.map((name) => [name, 'tiered_expr']))
  )
  const billingExpr = JSON.stringify(
    Object.fromEntries(
      names.map((name) => [name, 'tier("base", p * 1 + c * 2)'])
    )
  )
  const videoPromo = JSON.stringify(storedPromos)
  const onChange = vi.fn()
  const ref = createRef<ModelRatioVisualEditorHandle>()
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ModelRatioVisualEditor
        ref={ref}
        savedModelPrice='{}'
        savedModelRatio='{}'
        savedCacheRatio='{}'
        savedCreateCacheRatio='{}'
        savedCompletionRatio='{}'
        savedImageRatio='{}'
        savedAudioRatio='{}'
        savedAudioCompletionRatio='{}'
        savedBillingMode={billingMode}
        savedBillingExpr={billingExpr}
        savedVideoPromo={videoPromo}
        modelPrice='{}'
        modelRatio='{}'
        cacheRatio='{}'
        createCacheRatio='{}'
        completionRatio='{}'
        imageRatio='{}'
        audioRatio='{}'
        audioCompletionRatio='{}'
        billingMode={billingMode}
        billingExpr={billingExpr}
        videoPromo={videoPromo}
        onChange={onChange}
        onSave={vi.fn()}
        isSaving={false}
      />
    </QueryClientProvider>
  )
  const queryClient = client
  await waitFor(() => expect(queryClient.isFetching()).toBe(0))
  return { onChange, ref }
}

async function openModel(name: string) {
  const row = await screen.findByRole('row', {
    name: new RegExp(name.replaceAll('.', '\\.')),
  })
  fireEvent.click(within(row).getByText(name))
  await screen.findByRole('region', { name: 'Edit model pricing' })
}

function stagedPromos(onChange: ReturnType<typeof vi.fn>) {
  const calls = onChange.mock.calls.filter(
    (call) => call[0] === 'billing_setting.video_promo'
  )
  const last = calls.at(-1)
  return last ? JSON.parse(last[1] as string) : undefined
}

it('opening a video model shows its pricing tiers with the stored discount factors', async () => {
  await renderEditor()
  await openModel(SEEDANCE)

  expect(await screen.findByRole('spinbutton', { name: '1080p' })).toHaveValue(
    0.72
  )
  expect(screen.getByRole('spinbutton', { name: '480p / 720p' })).toHaveValue(
    null
  )
})

it('committing a changed factor stages the model discount and keeps the other models discounts', async () => {
  const { onChange, ref } = await renderEditor()
  await openModel(SEEDANCE)
  const factor = await screen.findByRole('spinbutton', { name: '1080p' })
  await userEvent.clear(factor)
  await userEvent.type(factor, '0.8')

  let committed = false
  await act(async () => {
    committed = (await ref.current?.commitOpenEditor()) ?? false
  })

  expect(committed).toBe(true)
  expect(stagedPromos(onChange)).toEqual({
    [SEEDANCE]: { ...storedPromos[SEEDANCE], factors: { '1080p': 0.8 } },
    [DOUBAO]: storedPromos[DOUBAO],
  })
})

it('a discount without its start and end time cannot be committed and says why', async () => {
  const { onChange, ref } = await renderEditor()
  await openModel(UNDISCOUNTED)
  await userEvent.type(
    await screen.findByRole('spinbutton', { name: '1080p' }),
    '0.9'
  )

  let committed = true
  await act(async () => {
    committed = (await ref.current?.commitOpenEditor()) ?? true
  })

  expect(committed).toBe(false)
  expect(
    screen.getByText('Set both the start and end time of the discount')
  ).toBeVisible()
  expect(stagedPromos(onChange)).toBeUndefined()
})

it('a model without video pricing tiers has no discount editor', async () => {
  await renderEditor()
  await openModel(TEXT_MODEL)
  await waitFor(() => expect(client?.isFetching()).toBe(0))

  expect(
    screen.queryByText('Video limited-time discount')
  ).not.toBeInTheDocument()
})

it('deleting a model row also removes its discount', async () => {
  const { onChange } = await renderEditor()
  const row = await screen.findByRole('row', { name: new RegExp(SEEDANCE) })

  await userEvent.click(within(row).getByRole('button', { name: 'Open menu' }))
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }))

  expect(stagedPromos(onChange)).toEqual({ [DOUBAO]: storedPromos[DOUBAO] })
})

it.each([
  ['fr', frLocale],
  ['ru', ruLocale],
  ['vi', viLocale],
])(
  'with the %s interface language the discount editor and its problems show no Chinese text',
  async (lng, resource) => {
    const i18n = createInstance()
    await i18n.use(initReactI18next).init({
      lng,
      fallbackLng: false,
      nsSeparator: false,
      resources: { [lng]: resource },
      interpolation: { escapeValue: false },
    })
    const { container } = render(
      <I18nextProvider i18n={i18n}>
        <VideoPromoEditor
          modelName={SEEDANCE}
          tiers={['base', '1080p']}
          value={{ factors: { '1080p': 0.72 }, start_at: 0, end_at: 0 }}
          onChange={vi.fn()}
        />
      </I18nextProvider>
    )

    expect(
      screen.getByText(
        i18n.t('Set both the start and end time of the discount')
      )
    ).toBeVisible()
    expect(container.textContent).not.toMatch(/\p{Script=Han}/u)
  }
)
