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
import i18next from 'i18next'
import { expect, it } from 'vitest'

import { renderAuditContent } from '../format'

const t = (key: string, options?: Record<string, unknown>) =>
  i18next.t(key, options)

it.each([
  [
    'customer_account.update',
    { username: 'acme' },
    'Updated the customer account of acme',
  ],
  [
    'customer_payment.create',
    { username: 'acme', amount: 100 },
    'Added a payment of 100 USD for acme',
  ],
  [
    'customer_payment.update',
    { username: 'acme', payment_id: 7 },
    'Edited payment #7 of acme',
  ],
  [
    'customer_payment.delete',
    { username: 'acme', payment_id: 7, amount: 50 },
    'Deleted payment #7 (50 USD) of acme',
  ],
])('the %s audit event reads as a sentence', (action, params, expected) => {
  expect(renderAuditContent({ op: { action, params } }, t)).toBe(expected)
})
