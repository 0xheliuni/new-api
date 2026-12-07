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
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { UserSelect } from '../user-select'

function user(id: number, username: string) {
  return {
    id,
    username,
    display_name: username.toUpperCase(),
    role: 1,
    status: 1,
    quota: 0,
    used_quota: 0,
    request_count: 0,
    group: 'default',
  }
}

function page(items: ReturnType<typeof user>[], total: number) {
  return {
    data: { success: true, data: { items, total, page: 1, page_size: 20 } },
  }
}

function renderSelect(value?: number) {
  const onChange = vi.fn()
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <UserSelect
        aria-label='Customer'
        value={value}
        onChange={onChange}
        placeholder='All customers'
        clearLabel='All customers'
      />
    </QueryClientProvider>
  )
  return onChange
}

afterEach(() => {
  vi.restoreAllMocks()
})

it('opening the select lists the latest 20 users with username, display name and ID', async () => {
  const get = vi
    .spyOn(api, 'get')
    .mockResolvedValue(page([user(9, 'alice')], 1))
  renderSelect()

  await userEvent.click(screen.getByRole('combobox', { name: 'Customer' }))

  expect(await screen.findByText('alice')).toBeInTheDocument()
  expect(screen.getByText('ALICE')).toBeInTheDocument()
  expect(screen.getByText('#9')).toBeInTheDocument()
  expect(get).toHaveBeenCalledWith('/api/user/', {
    params: { p: 1, page_size: 20, sort_by: undefined, sort_order: undefined },
  })
})

it('typing a keyword searches all users and choosing one reports that user', async () => {
  vi.spyOn(api, 'get').mockImplementation(async (url: string) =>
    url.startsWith('/api/user/search?keyword=bo')
      ? page([user(12, 'bob')], 1)
      : page([user(9, 'alice')], 1)
  )
  const onChange = renderSelect()

  await userEvent.click(screen.getByRole('combobox', { name: 'Customer' }))
  await userEvent.type(screen.getByPlaceholderText('Search users...'), 'bo')
  await userEvent.click(await screen.findByText('bob'))

  expect(onChange).toHaveBeenCalledWith({
    id: 12,
    username: 'bob',
    display_name: 'BOB',
  })
})

it('load more appends the next page of users', async () => {
  vi.spyOn(api, 'get').mockImplementation(
    async (_url: string, config?: unknown) => {
      const p = (config as { params: { p: number } }).params.p
      return p === 1
        ? page(
            Array.from({ length: 20 }, (_, i) =>
              user(100 - i, `user-${100 - i}`)
            ),
            21
          )
        : page([user(1, 'first-user')], 21)
    }
  )
  renderSelect()

  await userEvent.click(screen.getByRole('combobox', { name: 'Customer' }))
  await userEvent.click(
    await screen.findByRole('button', { name: 'Load more' })
  )

  expect(await screen.findByText('first-user')).toBeInTheDocument()
  expect(screen.getByText('user-100')).toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: 'Load more' })
  ).not.toBeInTheDocument()
})

it('a preselected user ID is shown by that user name', async () => {
  vi.spyOn(api, 'get').mockImplementation(async (url: string) =>
    url.startsWith('/api/user/search?keyword=12')
      ? page([user(12, 'bob')], 1)
      : page([], 0)
  )
  renderSelect(12)

  const trigger = screen.getByRole('combobox', { name: 'Customer' })
  await waitFor(() => expect(trigger).toHaveTextContent('bob'))
})
