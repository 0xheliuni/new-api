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
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios'
import { toast } from 'sonner'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/http-client'
import { createAppQueryClient } from '@/lib/query-client'
import { useAuthStore } from '@/stores/auth-store'
import { usePricingPreferencesStore } from '@/stores/pricing-preferences-store'

import type { ModelPricingConfig } from '../api'
import { ModelPricingPanel } from '../model-pricing-panel'
import { pricingOptions } from '../pricing'

const SEEDANCE = 'dreamina-seedance-2-5-260628'
const DOUBAO = 'doubao-seedance-2-5-260628'
const promoWindow = { start_at: 1764518400, end_at: 1767196799 }

const originalAdapter = api.defaults.adapter
let client: QueryClient | undefined

afterEach(() => {
  client?.clear()
  api.defaults.adapter = originalAdapter
  useAuthStore.getState().auth.setUser(null)
  localStorage.clear()
  vi.restoreAllMocks()
})

function reply(config: InternalAxiosRequestConfig, data: unknown) {
  return { data, status: 200, statusText: 'OK', headers: {}, config }
}

// Serves the models drawer for SEEDANCE. Each read of the stored discounts
// returns the next map, so a save can be checked against the latest one.
function renderDrawer(storedPromoReads: Record<string, unknown>[]) {
  useAuthStore
    .getState()
    .auth.setUser({ id: 1, username: 'administrator', role: 100 })
  usePricingPreferencesStore.setState({ currency: 'USD' })
  const values = {
    'billing_setting.billing_mode': 'tiered_expr',
    'billing_setting.billing_expr': 'tier("base", p * 1 + c * 2)',
  }
  const snapshot: ModelPricingConfig = {
    entries: [
      {
        model_name: SEEDANCE,
        version: 'v1',
        configured: values,
        effective: values,
      },
    ],
    options: pricingOptions({}),
    empty_version: 'empty',
  }
  const writes: { method?: string; url?: string; data: unknown }[] = []
  let promoReads = 0
  const adapter: AxiosAdapter = async (config) => {
    const { method, url } = config
    if (method === 'get' && url === '/api/status') {
      return reply(config, { success: true, data: {} })
    }
    if (method === 'get' && url === '/api/pricing') {
      return reply(config, { success: true, data: [], vendors: [] })
    }
    if (method === 'get' && url === '/api/option/model_pricing') {
      return reply(config, { success: true, data: snapshot })
    }
    if (method === 'get' && url === '/api/option/video_promo_tiers') {
      return reply(config, {
        success: true,
        data: { [SEEDANCE]: ['base', '1080p'], [DOUBAO]: ['base', '1080p'] },
      })
    }
    if (method === 'get' && url === '/api/option/') {
      const stored =
        storedPromoReads[Math.min(promoReads, storedPromoReads.length - 1)]
      promoReads += 1
      return reply(config, {
        success: true,
        data: [
          { key: 'billing_setting.video_promo', value: JSON.stringify(stored) },
        ],
      })
    }
    if (method === 'patch' || method === 'put') {
      writes.push({ method, url, data: JSON.parse(config.data as string) })
      return reply(config, { success: true, data: {} })
    }
    throw new Error(`Unexpected request: ${method} ${url}`)
  }
  api.defaults.adapter = adapter
  client = createAppQueryClient()
  render(
    <QueryClientProvider client={client}>
      <ModelPricingPanel modelName={SEEDANCE} />
    </QueryClientProvider>
  )
  return writes
}

it('saving a changed discount from the models drawer writes it into the latest stored discounts', async () => {
  const writes = renderDrawer([
    {
      [SEEDANCE]: { factors: { '1080p': 0.72 }, ...promoWindow },
      [DOUBAO]: { factors: { '1080p': 0.8 }, ...promoWindow },
    },
    {
      [SEEDANCE]: { factors: { '1080p': 0.72 }, ...promoWindow },
      [DOUBAO]: { factors: { '1080p': 0.75 }, ...promoWindow },
    },
  ])
  const saved = vi.spyOn(toast, 'success')
  const user = userEvent.setup()
  const factor = await screen.findByRole('spinbutton', { name: '1080p' })
  expect(factor).toHaveValue(0.72)

  await user.clear(factor)
  await user.type(factor, '0.6')
  await user.click(screen.getByRole('button', { name: 'Save model prices' }))

  await waitFor(() => expect(saved).toHaveBeenCalledWith('Model pricing saved'))
  expect(writes.map((write) => `${write.method} ${write.url}`)).toEqual([
    'patch /api/option/model_pricing',
    'put /api/option/',
  ])
  const promoWrite = writes[1].data as { key: string; value: string }
  expect(promoWrite.key).toBe('billing_setting.video_promo')
  expect(JSON.parse(promoWrite.value)).toEqual({
    [SEEDANCE]: { factors: { '1080p': 0.6 }, ...promoWindow },
    [DOUBAO]: { factors: { '1080p': 0.75 }, ...promoWindow },
  })
})

it('saving prices without touching the discount leaves the stored discounts alone', async () => {
  const writes = renderDrawer([
    { [SEEDANCE]: { factors: { '1080p': 0.72 }, ...promoWindow } },
  ])
  const saved = vi.spyOn(toast, 'success')
  const user = userEvent.setup()
  await screen.findByRole('spinbutton', { name: '1080p' })

  await user.click(screen.getByRole('button', { name: 'Save model prices' }))

  await waitFor(() => expect(saved).toHaveBeenCalledWith('Model pricing saved'))
  expect(writes.map((write) => `${write.method} ${write.url}`)).toEqual([
    'patch /api/option/model_pricing',
  ])
})
