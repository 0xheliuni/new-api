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
import { render } from '@testing-library/react'
import { vi, type MockInstance } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { BillManagement } from '../index'
import { billSearchSchema } from '../lib/search'

/** 以给定角色在 path 打开账单页；respond 按请求地址返回接口的 JSON 包体，headers 返回响应头。 */
export async function renderBillPage(options: {
  role: number
  path: string
  respond: (url: string) => unknown
  headers?: (url: string) => Record<string, string>
}) {
  useAuthStore
    .getState()
    .auth.setUser({ id: 1, username: 'operator', role: options.role })
  const get = vi.spyOn(api, 'get').mockImplementation(async (url: string) => ({
    data: options.respond(url),
    headers: options.headers?.(url) ?? {},
  }))
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const root = createRootRoute()
  const auth = createRoute({ getParentRoute: () => root, id: '_authenticated' })
  const billRoute = createRoute({
    getParentRoute: () => auth,
    path: 'bill-management/',
    validateSearch: billSearchSchema,
    component: BillManagement,
  })
  const router = createRouter({
    routeTree: root.addChildren([auth.addChildren([billRoute])]),
    history: createMemoryHistory({ initialEntries: [options.path] }),
  })
  await router.load()
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return { get: get as MockInstance }
}

/** 最后一次以 prefix 开头的 GET 请求的查询参数。 */
export function requestParams(
  get: MockInstance,
  prefix: string
): URLSearchParams {
  let url: string | undefined
  for (const call of get.mock.calls) {
    const value = String(call[0])
    if (value.startsWith(prefix)) url = value
  }
  return new URL(url ?? 'http://missing/', 'http://test').searchParams
}

export function ok(data: unknown) {
  return { success: true, data }
}
