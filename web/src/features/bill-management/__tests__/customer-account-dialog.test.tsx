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
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import type { BillingAccountView } from '../api'
import { CustomerAccountDialog } from '../components/customer-account-dialog'

const today = new Date(2026, 11, 2)
const todaySeconds = Math.floor(today.getTime() / 1000)

const creditAccount = {
  user_id: 2,
  settlement_type: 'credit' as const,
  credit_limit_usd: 1000,
  start_at: todaySeconds,
  updated_at: 1,
}

function renderDialog(view: BillingAccountView) {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: view },
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <CustomerAccountDialog
        open
        onOpenChange={() => undefined}
        user={{ id: 2, username: 'customer' }}
      />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 2, 10, 30))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('setting up a credit account saves the limit with a billing start of today at midnight', async () => {
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true, data: creditAccount } })
  renderDialog({ account: null, payments: [] })

  await userEvent.click(await screen.findByRole('button', { name: 'Credit' }))
  await userEvent.type(screen.getByLabelText('Credit limit (USD)'), '500')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() =>
    expect(put).toHaveBeenCalledWith('/api/user/2/billing_account', {
      settlement_type: 'credit',
      credit_limit: 500,
      start_at: todaySeconds,
    })
  )
})

it('a credit limit above one billion dollars is not sent', async () => {
  const put = vi.spyOn(api, 'put')
  renderDialog({ account: null, payments: [] })

  await userEvent.click(await screen.findByRole('button', { name: 'Credit' }))
  await userEvent.type(
    screen.getByLabelText('Credit limit (USD)'),
    '1000000001'
  )
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  expect(put).not.toHaveBeenCalled()
})

it('payments can only be added once the account exists', async () => {
  renderDialog({ account: null, payments: [] })

  await screen.findByRole('button', { name: 'Credit' })
  expect(
    screen.queryByRole('button', { name: 'Add payment' })
  ).not.toBeInTheDocument()
})

it('adding a payment posts the date, amount and note', async () => {
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true, data: {} } })
  renderDialog({ account: creditAccount, payments: [] })

  await userEvent.click(
    await screen.findByRole('button', { name: 'Add payment' })
  )
  await userEvent.type(screen.getByLabelText('Amount (USD)'), '120.5')
  await userEvent.type(screen.getByLabelText('Note'), 'wire')
  const saveButton = screen.getAllByRole('button', { name: 'Save' }).at(-1)
  if (!saveButton) throw new Error('payment save button missing')
  await userEvent.click(saveButton)

  await waitFor(() =>
    expect(post).toHaveBeenCalledWith('/api/user/2/billing_account/payments', {
      amount: 120.5,
      paid_at: todaySeconds,
      note: 'wire',
    })
  )
})

it('editing a payment updates that payment', async () => {
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true, data: {} } })
  renderDialog({
    account: creditAccount,
    payments: [
      {
        id: 5,
        amount_usd: 100,
        paid_at: todaySeconds,
        note: 'old',
        operator: 'operator',
      },
    ],
  })

  await userEvent.click(await screen.findByRole('button', { name: 'Edit' }))
  const amount = screen.getByLabelText('Amount (USD)')
  await userEvent.clear(amount)
  await userEvent.type(amount, '80')
  const saveButton = screen.getAllByRole('button', { name: 'Save' }).at(-1)
  if (!saveButton) throw new Error('payment save button missing')
  await userEvent.click(saveButton)

  await waitFor(() =>
    expect(put).toHaveBeenCalledWith('/api/user/2/billing_account/payments/5', {
      amount: 80,
      paid_at: todaySeconds,
      note: 'old',
    })
  )
})

it('deleting a payment asks for confirmation first', async () => {
  const del = vi
    .spyOn(api, 'delete')
    .mockResolvedValue({ data: { success: true } })
  renderDialog({
    account: creditAccount,
    payments: [
      {
        id: 5,
        amount_usd: 100,
        paid_at: todaySeconds,
        note: 'old',
        operator: 'operator',
      },
    ],
  })

  await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
  expect(del).not.toHaveBeenCalled()
  const confirm = await screen.findByRole('alertdialog')
  await userEvent.click(within(confirm).getByRole('button', { name: 'Delete' }))

  await waitFor(() =>
    expect(del).toHaveBeenCalledWith('/api/user/2/billing_account/payments/5')
  )
})
