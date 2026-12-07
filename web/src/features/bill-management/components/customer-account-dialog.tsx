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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { DateTimePicker } from '@/components/datetime-picker'
import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import dayjs from '@/lib/dayjs'

import {
  getBillingAccount,
  saveBillingAccount,
  type BillingAccountInput,
  type CustomerAccount,
  type SettlementType,
} from '../api'
import { isValidCustomerAmount } from '../lib/account'
import { settlementLabelKey } from '../lib/format'
import { CustomerPayments } from './customer-payments'

interface CustomerAccountDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  user: { id: number; username: string }
}

/** 客户账户：结算方式、授信额度、起算时间和收款，只用于账单对账，不影响调用和扣费。 */
export function CustomerAccountDialog(props: CustomerAccountDialogProps) {
  const { t } = useTranslation()
  const view = useQuery({
    queryKey: ['bill', 'billing-account', props.user.id],
    queryFn: () => getBillingAccount(props.user.id),
    enabled: props.open,
  })

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={`${t('Customer account')} · ${props.user.username}`}
      description={t(
        'Used only for bill reconciliation; it does not affect API access or charges.'
      )}
      contentClassName='sm:max-w-2xl'
      bodyClassName='space-y-6'
    >
      {view.data ? (
        <>
          <CustomerAccountForm
            key={view.data.account?.updated_at ?? 'new'}
            userId={props.user.id}
            account={view.data.account}
          />
          {view.data.account && (
            <CustomerPayments
              userId={props.user.id}
              payments={view.data.payments}
            />
          )}
        </>
      ) : (
        <div className='text-muted-foreground text-sm'>{t('Loading...')}</div>
      )}
    </Dialog>
  )
}

interface CustomerAccountFormProps {
  userId: number
  account: CustomerAccount | null
}

/** 账户设置；以账户的更新时间为 key，保存后用服务端的新值重新初始化。 */
function CustomerAccountForm(props: CustomerAccountFormProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [settlement, setSettlement] = useState<SettlementType | undefined>(
    props.account?.settlement_type
  )
  const [creditLimit, setCreditLimit] = useState(
    props.account?.settlement_type === 'credit'
      ? String(props.account.credit_limit_usd)
      : ''
  )
  const [startAt, setStartAt] = useState<Date>(() =>
    props.account
      ? new Date(props.account.start_at * 1000)
      : dayjs().startOf('day').toDate()
  )

  const save = useMutation({
    mutationFn: (body: BillingAccountInput) =>
      saveBillingAccount(props.userId, body),
    onSuccess: () => {
      toast.success(t('Saved successfully'))
      void queryClient.invalidateQueries({ queryKey: ['bill'] })
    },
  })

  const handleSave = () => {
    if (!settlement) {
      toast.error(t('Select a settlement type'))
      return
    }
    const limit = Number(creditLimit)
    if (settlement === 'credit' && !isValidCustomerAmount(limit)) {
      toast.error(
        t('Credit limit must be greater than 0 and at most 1,000,000,000 USD')
      )
      return
    }
    save.mutate({
      settlement_type: settlement,
      credit_limit: settlement === 'credit' ? limit : 0,
      start_at: Math.floor(startAt.getTime() / 1000),
    })
  }

  return (
    <section className='space-y-4'>
      <div className='space-y-2'>
        <Label>{t('Settlement')}</Label>
        <div className='flex gap-1'>
          {(['credit', 'prepaid'] as const).map((type) => (
            <Button
              key={type}
              type='button'
              size='sm'
              variant={settlement === type ? 'default' : 'outline'}
              aria-pressed={settlement === type}
              onClick={() => setSettlement(type)}
            >
              {t(settlementLabelKey(type))}
            </Button>
          ))}
        </div>
      </div>
      {settlement === 'credit' && (
        <div className='space-y-2'>
          <Label htmlFor='customer-credit-limit'>
            {t('Credit limit (USD)')}
          </Label>
          <Input
            id='customer-credit-limit'
            type='number'
            min={0}
            step='0.01'
            value={creditLimit}
            onChange={(e) => setCreditLimit(e.target.value)}
          />
        </div>
      )}
      <div className='space-y-2'>
        <Label>{t('Billing start')}</Label>
        <DateTimePicker
          value={startAt}
          onChange={(date) => date && setStartAt(date)}
        />
        <p className='text-muted-foreground text-xs'>
          {t('Usage before this time is not counted in the account balance.')}
        </p>
      </div>
      <div className='flex justify-end'>
        <Button type='button' onClick={handleSave} disabled={save.isPending}>
          {t('Save')}
        </Button>
      </div>
    </section>
  )
}
