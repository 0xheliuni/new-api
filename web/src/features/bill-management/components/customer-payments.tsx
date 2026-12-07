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
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { DatePicker } from '@/components/date-picker'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatUsd } from '@/features/cost/lib'
import dayjs from '@/lib/dayjs'

import {
  createBillingPayment,
  deleteBillingPayment,
  updateBillingPayment,
  type CustomerPayment,
} from '../api'
import { isValidCustomerAmount } from '../lib/account'

interface CustomerPaymentsProps {
  userId: number
  payments: CustomerPayment[]
}

/** 正在新增（无 id）或修改的一笔收款。 */
interface PaymentDraft {
  id?: number
  paidAt: Date
  amount: string
  note: string
}

/** 收款列表：日期、金额、备注、操作人；可新增、修改，删除前确认。 */
export function CustomerPayments(props: CustomerPaymentsProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<PaymentDraft | null>(null)
  const [deleting, setDeleting] = useState<CustomerPayment | null>(null)

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['bill'] })

  const save = useMutation({
    mutationFn: (next: PaymentDraft) => {
      const body = {
        amount: Number(next.amount),
        paid_at: Math.floor(next.paidAt.getTime() / 1000),
        note: next.note.trim(),
      }
      return next.id
        ? updateBillingPayment(props.userId, next.id, body)
        : createBillingPayment(props.userId, body)
    },
    onSuccess: () => {
      toast.success(t('Saved successfully'))
      setDraft(null)
      void refresh()
    },
  })

  const remove = useMutation({
    mutationFn: (payment: CustomerPayment) =>
      deleteBillingPayment(props.userId, payment.id ?? 0),
    onSuccess: () => {
      toast.success(t('Deleted successfully'))
      setDeleting(null)
      void refresh()
    },
  })

  const handleSave = () => {
    if (!draft) return
    if (!isValidCustomerAmount(Number(draft.amount))) {
      toast.error(
        t('Payment amount must be greater than 0 and at most 1,000,000,000 USD')
      )
      return
    }
    save.mutate(draft)
  }

  const columns: StaticDataTableColumn<CustomerPayment>[] = [
    {
      id: 'paid_at',
      header: t('Payment date'),
      cell: (payment) => dayjs.unix(payment.paid_at).format('YYYY-MM-DD'),
    },
    {
      id: 'amount',
      header: t('Amount (USD)'),
      cell: (payment) => (
        <span className='tabular-nums'>{formatUsd(payment.amount_usd, 6)}</span>
      ),
    },
    { id: 'note', header: t('Note'), cell: (payment) => payment.note || '-' },
    {
      id: 'operator',
      header: t('Operator'),
      cell: (payment) => payment.operator || '-',
    },
    {
      id: 'actions',
      header: '',
      cell: (payment) => (
        <div className='flex justify-end gap-1'>
          <Button
            type='button'
            variant='ghost'
            size='sm'
            onClick={() =>
              setDraft({
                id: payment.id,
                paidAt: new Date(payment.paid_at * 1000),
                amount: String(payment.amount_usd),
                note: payment.note ?? '',
              })
            }
          >
            {t('Edit')}
          </Button>
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='text-destructive'
            onClick={() => setDeleting(payment)}
          >
            {t('Delete')}
          </Button>
        </div>
      ),
    },
  ]

  return (
    <section className='space-y-3'>
      <div className='flex items-center justify-between gap-2'>
        <h3 className='text-sm font-medium'>{t('Payments')}</h3>
        {!draft && (
          <Button
            type='button'
            size='sm'
            variant='outline'
            onClick={() =>
              setDraft({
                paidAt: dayjs().startOf('day').toDate(),
                amount: '',
                note: '',
              })
            }
          >
            {t('Add payment')}
          </Button>
        )}
      </div>

      {draft && (
        <div className='bg-muted/30 grid gap-3 rounded-lg border p-3 sm:grid-cols-3'>
          <div className='space-y-1.5'>
            <Label>{t('Payment date')}</Label>
            <DatePicker
              selected={draft.paidAt}
              onSelect={(date) => date && setDraft({ ...draft, paidAt: date })}
            />
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='customer-payment-amount'>{t('Amount (USD)')}</Label>
            <Input
              id='customer-payment-amount'
              type='number'
              min={0}
              step='0.01'
              value={draft.amount}
              onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
            />
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='customer-payment-note'>{t('Note')}</Label>
            <Input
              id='customer-payment-note'
              maxLength={255}
              value={draft.note}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            />
          </div>
          <div className='flex justify-end gap-2 sm:col-span-3'>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => setDraft(null)}
            >
              {t('Cancel')}
            </Button>
            <Button
              type='button'
              size='sm'
              onClick={handleSave}
              disabled={save.isPending}
            >
              {t('Save')}
            </Button>
          </div>
        </div>
      )}

      <StaticDataTable<CustomerPayment>
        columns={columns}
        data={props.payments}
        getRowKey={(payment, index) => payment.id ?? index}
        empty={props.payments.length === 0}
        emptyContent={t('No payments yet')}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
        title={t('Delete payment')}
        desc={
          deleting
            ? t(
                'Delete the payment of {{amount}} on {{date}}? This cannot be undone.',
                {
                  amount: formatUsd(deleting.amount_usd, 6),
                  date: dayjs.unix(deleting.paid_at).format('YYYY-MM-DD'),
                }
              )
            : ''
        }
        destructive
        confirmText={t('Delete')}
        isLoading={remove.isPending}
        handleConfirm={() => {
          if (deleting) remove.mutate(deleting)
        }}
      />
    </section>
  )
}
