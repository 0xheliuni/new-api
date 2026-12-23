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
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { cleanup, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it } from 'vitest'

import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { useSidebarData } from '../use-sidebar-data'

afterEach(() => {
  cleanup()
  useAuthStore.getState().auth.reset()
})

// Importing routeTree.gen.ts would load every page module (charts, editors),
// so the generated route list is read as text and matched with the router's
// own path matching instead.
function createGeneratedPathRouter() {
  const source = readFileSync(
    resolve(import.meta.dirname, '../../routeTree.gen.ts'),
    'utf8'
  )
  const union = source.match(/fullPaths:((?:\s*\|\s*'[^']*')+)/)?.[1] ?? ''
  const root = createRootRoute()
  const routes = Array.from(union.matchAll(/'([^']*)'/g), (match) =>
    createRoute({ getParentRoute: () => root, path: match[1] })
  )
  return createRouter({
    routeTree: root.addChildren(routes),
    history: createMemoryHistory(),
  })
}

describe('sidebar navigation targets', () => {
  it('every root sidebar link a super admin sees resolves to a registered route', () => {
    useAuthStore.getState().auth.setUser({
      id: 1,
      username: 'root',
      role: ROLE.SUPER_ADMIN,
    })
    const queryClient = new QueryClient()
    function Wrapper(props: { children: ReactNode }) {
      return (
        <QueryClientProvider client={queryClient}>
          {props.children}
        </QueryClientProvider>
      )
    }
    const { result } = renderHook(() => useSidebarData(), { wrapper: Wrapper })
    const router = createGeneratedPathRouter()

    const urls = result.current.navGroups
      .flatMap((group) => group.items)
      .flatMap((item) => {
        if (item.url) return [String(item.url)]
        return (item.items ?? []).map((subItem) => String(subItem.url))
      })
    const unmatched = urls.filter((url) => {
      const [, , foundRoute] = router.getMatchedRoutes(url)
      return foundRoute === undefined
    })

    expect(unmatched).toEqual([])
  })
})
