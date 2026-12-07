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
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import type { BillCustomerRow, BillStatement, BillStatementLine } from '../api'
import { ok, renderBillPage, requestParams } from './bill-page-harness'

const asOf = Math.floor(new Date(2026, 11, 2, 23, 59, 59).getTime() / 1000)

function line(overrides: Partial<BillStatementLine>): BillStatementLine {
  return {
    request_count: 1,
    prompt_tokens: 10,
    completion_tokens: 5,
    list_amount_usd: 1,
    amount_usd: 1,
    amount_cny: 6.8,
    discount_ratio: 1,
    ratio_source: 'group',
    ...overrides,
  }
}

const totals = {
  as_of: asOf,
  payable_usd: 106,
  paid_usd: 100,
  pending_usd: 6,
  remaining_usd: -6,
  payable_cny: 720.8,
  paid_cny: 680,
  pending_cny: 40.8,
  remaining_cny: -40.8,
}

function statement(overrides: Partial<BillStatement>): BillStatement {
  return {
    customer: { id: 2, username: 'customer', display_name: 'Customer Co' },
    account: {
      user_id: 2,
      settlement_type: 'prepaid',
      credit_limit_usd: 0,
      start_at: asOf - 86399,
      updated_at: 1,
    },
    totals,
    period: {
      total: line({
        amount_usd: 206,
        list_amount_usd: 280,
        discount_ratio: 0.735714,
        ratio_source: 'mixed',
      }),
      models: [
        line({
          model_name: 'm-b',
          amount_usd: 126,
          list_amount_usd: 180,
          discount_ratio: 0.7,
          ratio_source: 'dedicated',
        }),
        line({
          model_name: 'm-a',
          amount_usd: 80,
          list_amount_usd: 100,
          discount_ratio: 0.8,
        }),
      ],
    },
    payments: [
      {
        id: 1,
        amount_usd: 100,
        paid_at: asOf - 3600,
        note: 'wire',
        operator: 'operator',
      },
    ],
    exchange_rate: 6.8,
    truncated: false,
    ...overrides,
  }
}

const customers: BillCustomerRow[] = [
  {
    customer: { id: 4, username: 'other', display_name: 'Other' },
    settlement_type: '',
    credit_limit_usd: 0,
    period: line({ amount_usd: 30 }),
    totals: null,
  },
  {
    customer: { id: 2, username: 'customer', display_name: 'Customer Co' },
    settlement_type: 'prepaid',
    credit_limit_usd: 0,
    period: line({ amount_usd: 10 }),
    totals,
  },
]

function respond(view: BillStatement) {
  return (url: string) => {
    if (url.startsWith('/api/log/bill/customers')) {
      return ok({
        items: customers,
        total: 2,
        page: 1,
        page_size: 20,
        summary: line({ amount_usd: 40 }),
      })
    }
    if (url.startsWith('/api/user/')) {
      return ok({ account: view.account, payments: view.payments })
    }
    return ok(view)
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 2, 10, 30))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  useAuthStore.getState().auth.reset()
})

it('without a customer the admin summary lists customers and choosing one opens that statement', async () => {
  const { get } = await renderBillPage({
    role: ROLE.ADMIN,
    path: '/bill-management/',
    respond: respond(statement({})),
  })

  expect(await screen.findByText('other')).toBeInTheDocument()
  expect(screen.getByText('-$6.00')).toHaveClass('text-destructive')

  await userEvent.click(screen.getByRole('button', { name: /^customer/ }))

  await waitFor(() =>
    expect(requestParams(get, '/api/log/bill/statement').get('user_id')).toBe(
      '2'
    )
  )
})

it('a customer statement shows the account as of the end time and each model with its discount', async () => {
  await renderBillPage({
    role: ROLE.ADMIN,
    path: '/bill-management/?userId=2',
    respond: respond(statement({})),
  })

  expect(
    await screen.findByText('As of 2026-12-02 23:59:59')
  ).toBeInTheDocument()
  expect(screen.getByText('-$6.00')).toHaveClass('text-destructive')
  const rows = screen.getAllByRole('row').map((row) => row.textContent ?? '')
  const order = ['m-b', 'm-a', 'Total'].map((name) =>
    rows.findIndex((text) => text.includes(name))
  )
  expect(order).toEqual([...order].sort((a, b) => a - b))
  expect(screen.getByText('×0.70')).toBeInTheDocument()
  expect(screen.getByText('Dedicated ratio')).toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: 'Manage account' })
  ).toBeInTheDocument()
})

it('a customer without an account offers the admin to set one up', async () => {
  await renderBillPage({
    role: ROLE.ADMIN,
    path: '/bill-management/?userId=2',
    respond: respond(statement({ account: null, totals: null, payments: [] })),
  })

  await userEvent.click(
    await screen.findByRole('button', { name: 'Set up account' })
  )

  expect(
    await screen.findByRole('dialog', { name: 'Customer account · customer' })
  ).toBeInTheDocument()
})

it('customers see their own statement without account management', async () => {
  const { get } = await renderBillPage({
    role: ROLE.USER,
    path: '/bill-management/',
    respond: respond(
      statement({ payments: [{ amount_usd: 100, paid_at: asOf - 3600 }] })
    ),
  })

  expect(
    await screen.findByText('As of 2026-12-02 23:59:59')
  ).toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: 'Manage account' })
  ).not.toBeInTheDocument()
  expect(
    requestParams(get, '/api/log/self/bill/statement').has('user_id')
  ).toBe(false)
})
