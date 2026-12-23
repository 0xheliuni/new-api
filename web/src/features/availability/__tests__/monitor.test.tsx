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
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { AvailabilityMonitor } from '..'
import type { AvailabilityEntity } from '../types'

vi.mock('@visactor/react-vchart', () => ({ VChart: () => null }))
vi.mock('@visactor/vchart', () => ({
  ThemeManager: { setCurrentTheme: vi.fn() },
}))

const empty = { best: [null], lines: [] }

function entity(name: string, rate: number | null): AvailabilityEntity {
  return {
    id: name,
    name,
    requests: 1240,
    hours: ['05:00'],
    current: { successRatePct: rate, ttftMs: null, latencyMs: 1530, tps: null },
    metrics: {
      successRate: { best: [rate], lines: [] },
      ttft: empty,
      latency: { best: [1530], lines: [] },
      tps: empty,
    },
  }
}

const clients: QueryClient[] = []
afterEach(() => {
  clients.splice(0).forEach((client) => client.clear())
})

async function renderMonitor() {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  clients.push(client)
  const root = createRootRoute()
  const auth = createRoute({ getParentRoute: () => root, id: '_authenticated' })
  const availability = createRoute({
    getParentRoute: () => auth,
    path: 'availability/',
    component: AvailabilityMonitor,
  })
  const router = createRouter({
    routeTree: root.addChildren([auth.addChildren([availability])]),
    history: createMemoryHistory({ initialEntries: ['/availability/'] }),
  })
  await router.load()
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

test('switching dimensions opens the new first entry, updates the worst status and keeps the live RPM', async () => {
  const user = userEvent.setup()
  vi.spyOn(api, 'get').mockImplementation(async (url, config) => {
    if (url.endsWith('/rpm')) {
      return { data: { success: true, data: { rpm: 1234 } } }
    }
    const params = config?.params as { dimension?: string } | undefined
    const models = params?.dimension === 'model'
    const entities = models
      ? [entity('model-A', 99)]
      : [entity('default', 98), entity('vip', 94)]
    return {
      data: {
        success: true,
        data: { entities, truncated: !models, generatedAt: 1710000000 },
      },
    }
  })
  await renderMonitor()
  expect(await screen.findByText('Service Incident')).toBeVisible()
  expect(screen.getByText('Showing the busiest entries only')).toBeVisible()
  expect(screen.getByText(/Last updated:/)).toBeVisible()
  expect(screen.getByText('1,234')).toBeVisible()
  await user.click(screen.getByRole('tab', { name: 'Models' }))
  const model = await screen.findByRole('group', { name: 'model-A' })
  expect(within(model).getByText('1.53 s')).toBeVisible()
  expect(screen.getByRole('tab', { name: 'Models' })).toHaveAttribute(
    'aria-selected',
    'true'
  )
  expect(screen.getByText('All Systems Operational')).toBeVisible()
  expect(
    screen.queryByText('Showing the busiest entries only')
  ).not.toBeInTheDocument()
  await user.click(screen.getByRole('tab', { name: 'Groups' }))
  expect(await screen.findByRole('group', { name: 'default' })).toBeVisible()
  expect(screen.getByText('1,234')).toBeVisible()
})

test('a failed query offers retry and disabled collection is not reported as healthy', async () => {
  const user = userEvent.setup()
  let disabled = false
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url.endsWith('/rpm')) {
      return { data: { success: true, data: { rpm: 0 } } }
    }
    if (!disabled) return { data: { success: false, message: 'Unavailable' } }
    return {
      data: { success: true, data: { entities: [], metricsDisabled: true } },
    }
  })
  await renderMonitor()
  const retry = await screen.findByRole('button', { name: 'Retry' })
  expect(screen.queryByText('No availability data yet')).not.toBeInTheDocument()
  disabled = true
  await user.click(retry)
  expect(
    await screen.findByText('Performance metrics collection is disabled')
  ).toBeVisible()
  expect(screen.queryByText('All Systems Operational')).not.toBeInTheDocument()
})

test('a pending dimension shows a busy panel and an empty response shows the no-traffic message', async () => {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url.endsWith('/rpm')) {
      return { data: { success: true, data: { rpm: 0 } } }
    }
    await promise
    return {
      data: { success: true, data: { entities: [], metricsDisabled: false } },
    }
  })
  await renderMonitor()
  const panel = await screen.findByRole('tabpanel', {
    name: 'Groups',
    busy: true,
  })
  expect(screen.queryByText('No availability data yet')).not.toBeInTheDocument()
  resolve()
  expect(
    await within(panel).findByText('No availability data yet')
  ).toBeVisible()
  expect(panel).toHaveAttribute('aria-busy', 'false')
})
