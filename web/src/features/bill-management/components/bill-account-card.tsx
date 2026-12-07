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
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { MoneyDualCell } from '@/features/cost/components/money-dual-cell'
import { formatUsd, useMoneyPrimaryCurrency } from '@/features/cost/lib'
import dayjs from '@/lib/dayjs'
import { formatTimestampToDate } from '@/lib/format'

import type { BillStatement } from '../api'
import { settlementLabelKey } from '../lib/format'

/** 结算方式：授信 / 预付，未设置时显示为灰字。 */
export function SettlementBadge(props: { type: string | undefined }) {
  const { t } = useTranslation()
  if (!props.type) {
    return <span className='text-muted-foreground'>{t('Not set')}</span>
  }
  return <Badge variant='outline'>{t(settlementLabelKey(props.type))}</Badge>
}

interface BillAccountCardProps {
  statement: BillStatement
  canManage: boolean
  onManage: () => void
}

/** 客户账户卡片：结算方式、授信额度、起算时间，截至结束时间的累计应付、已付、待付、剩余与收款。 */
export function BillAccountCard(props: BillAccountCardProps) {
  const { t } = useTranslation()
  const primary = useMoneyPrimaryCurrency()
  const account = props.statement.account
  const totals = props.statement.totals

  if (!account || !totals) {
    return (
      <div className='bg-card/50 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm'>
        <span className='text-muted-foreground'>
          {t('No customer account set up')}
        </span>
        {props.canManage && (
          <Button
            type='button'
            size='sm'
            variant='outline'
            onClick={props.onManage}
          >
            {t('Set up account')}
          </Button>
        )}
      </div>
    )
  }

  const money = (amount: number, className?: string) => (
    <MoneyDualCell
      amount={amount}
      native='usd'
      primary={primary}
      exchangeRate={props.statement.exchange_rate}
      maximumFractionDigits={6}
      className='items-start'
      primaryClassName={className}
    />
  )
  const figures = [
    { label: t('Total payable'), value: money(totals.payable_usd) },
    { label: t('Paid'), value: money(totals.paid_usd) },
    { label: t('Amount due'), value: money(totals.pending_usd) },
    {
      label: t('Remaining'),
      value: money(
        totals.remaining_usd,
        totals.remaining_usd < 0 ? 'text-destructive font-semibold' : undefined
      ),
    },
  ]

  return (
    <section
      aria-label={t('Customer account')}
      className='bg-card/50 space-y-3 rounded-lg border p-3'
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex flex-wrap items-center gap-x-4 gap-y-1 text-sm'>
          <span className='font-medium'>
            {props.statement.customer.username}
          </span>
          <SettlementBadge type={account.settlement_type} />
          {account.settlement_type === 'credit' && (
            <span className='text-muted-foreground'>
              {t('Credit limit')}:{' '}
              <span className='text-foreground tabular-nums'>
                {formatUsd(account.credit_limit_usd, 6)}
              </span>
            </span>
          )}
          <span className='text-muted-foreground'>
            {t('Billing start')}:{' '}
            <span className='text-foreground tabular-nums'>
              {formatTimestampToDate(account.start_at)}
            </span>
          </span>
        </div>
        {props.canManage && (
          <Button
            type='button'
            size='sm'
            variant='outline'
            onClick={props.onManage}
          >
            {t('Manage account')}
          </Button>
        )}
      </div>
      <div className='text-muted-foreground text-xs'>
        {t('As of {{time}}', { time: formatTimestampToDate(totals.as_of) })}
      </div>
      <dl className='grid grid-cols-2 gap-3 sm:grid-cols-4'>
        {figures.map((figure) => (
          <div key={figure.label} className='space-y-1'>
            <dt className='text-muted-foreground text-xs'>{figure.label}</dt>
            <dd>{figure.value}</dd>
          </div>
        ))}
      </dl>
      {props.statement.payments.length > 0 && (
        <Collapsible>
          <CollapsibleTrigger
            render={
              <Button
                type='button'
                variant='ghost'
                size='sm'
                className='px-2'
              />
            }
          >
            {t('Payments')} ({props.statement.payments.length})
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className='divide-y text-sm'>
              {props.statement.payments.map((payment) => (
                <li
                  key={`${payment.id ?? ''}-${payment.paid_at}-${payment.amount_usd}`}
                  className='flex flex-wrap gap-x-4 py-1.5'
                >
                  <span className='tabular-nums'>
                    {dayjs.unix(payment.paid_at).format('YYYY-MM-DD')}
                  </span>
                  <span className='tabular-nums'>
                    {formatUsd(payment.amount_usd, 6)}
                  </span>
                  {payment.note && (
                    <span className='text-muted-foreground'>
                      {payment.note}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      )}
    </section>
  )
}
