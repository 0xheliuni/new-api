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
import { useAuthStore } from '@/stores/auth-store'

import { UsersMutateDrawer } from '../users-mutate-drawer'
import { UsersProvider } from '../users-provider'

function renderCreateDrawer() {
  useAuthStore
    .getState()
    .auth.setUser({ id: 1, username: 'operator', role: 100 })
  vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
    if (url === '/api/group/') {
      return { data: { success: true, data: ['default'] } }
    }
    return { data: { success: true, data: { resources: [], roles: [] } } }
  })
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <UsersProvider>
        <UsersMutateDrawer open onOpenChange={() => undefined} />
      </UsersProvider>
    </QueryClientProvider>
  )
  return post
}

async function fillAccount() {
  await userEvent.type(screen.getByLabelText('Username'), 'prepaid-co')
  await userEvent.type(screen.getByLabelText('Password'), 'password-123')
}

afterEach(() => {
  vi.restoreAllMocks()
  useAuthStore.getState().auth.reset()
})

it('creating a prepaid customer sends the prepaid amount as the billing account', async () => {
  const post = renderCreateDrawer()
  await fillAccount()

  await userEvent.click(screen.getByRole('combobox', { name: 'Settlement' }))
  await userEvent.click(await screen.findByRole('option', { name: 'Prepaid' }))
  await userEvent.type(screen.getByLabelText('Prepaid amount (USD)'), '500')
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))

  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/user/',
      expect.objectContaining({
        username: 'prepaid-co',
        billing_account: { settlement_type: 'prepaid', prepaid_amount: 500 },
      }),
      expect.anything()
    )
  )
})

it('a credit customer without a credit limit is not created', async () => {
  const post = renderCreateDrawer()
  await fillAccount()

  await userEvent.click(screen.getByRole('combobox', { name: 'Settlement' }))
  await userEvent.click(await screen.findByRole('option', { name: 'Credit' }))
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))

  expect(
    await screen.findByText(
      'Credit limit must be greater than 0 and at most 1,000,000,000 USD'
    )
  ).toBeInTheDocument()
  expect(post).not.toHaveBeenCalled()
})

it('without a settlement type the user is created without a billing account', async () => {
  const post = renderCreateDrawer()
  await fillAccount()

  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))

  await waitFor(() => expect(post).toHaveBeenCalled())
  expect(post.mock.calls[0][1]).not.toHaveProperty('billing_account')
})
