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
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { UserQuotaDialog } from '../user-quota-dialog'

function renderDialog() {
  render(
    <UserQuotaDialog
      open
      onOpenChange={() => {}}
      userId={2}
      currentQuota={0}
      onSuccess={() => {}}
    />
  )
}

function submittedPayload(
  post: ReturnType<typeof vi.spyOn>
): Record<string, unknown> {
  expect(post).toHaveBeenCalledTimes(1)
  return post.mock.calls[0][1] as Record<string, unknown>
}

afterEach(() => {
  vi.restoreAllMocks()
})

// 增加额度必须带上计入口径，默认是授信额度。
it('adding quota sends the default credit billing type', async () => {
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  renderDialog()

  await userEvent.type(screen.getByRole('spinbutton'), '10')
  await userEvent.click(screen.getByRole('button', { name: 'Confirm' }))

  await waitFor(() => expect(post).toHaveBeenCalled())
  const payload = submittedPayload(post)
  expect(payload).toMatchObject({ action: 'add_quota', mode: 'add' })
  expect(payload.billing_type).toBe('credit')
})

// 选「已付」时把本次金额记成一笔收款。
it('adding quota can be recorded as paid', async () => {
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  renderDialog()

  await userEvent.click(screen.getByRole('button', { name: 'Paid' }))
  await userEvent.type(screen.getByRole('spinbutton'), '20')
  await userEvent.click(screen.getByRole('button', { name: 'Confirm' }))

  await waitFor(() => expect(post).toHaveBeenCalled())
  expect(submittedPayload(post).billing_type).toBe('paid')
})

// 减少、覆盖不涉及客户账户，既不出计入口径选项，也不传 billing_type。
it('subtract and override do not send a billing type', async () => {
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  renderDialog()

  await userEvent.click(screen.getByRole('button', { name: 'Subtract' }))
  expect(
    screen.queryByText('Count toward customer account')
  ).not.toBeInTheDocument()
  await userEvent.type(screen.getByRole('spinbutton'), '5')
  await userEvent.click(screen.getByRole('button', { name: 'Confirm' }))

  await waitFor(() => expect(post).toHaveBeenCalled())
  const payload = submittedPayload(post)
  expect(payload.mode).toBe('subtract')
  expect(payload).not.toHaveProperty('billing_type')
})
