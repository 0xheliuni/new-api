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
import { useIsFetching } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import type { Table } from '@tanstack/react-table'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import {
  DEFAULT_EXCHANGE_RATE,
  ExchangeRateInput,
  normalizeExchangeRate,
} from '@/components/exchange-rate-input'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { CompactDateTimeRangePicker } from '@/features/usage-logs/components/compact-date-time-range-picker'
import {
  LogsFilterField,
  LogsFilterInput,
  LogsFilterToolbar,
} from '@/features/usage-logs/components/logs-filter-toolbar'
import { UserSelect } from '@/features/users/components/user-select'
import { useIsAdmin } from '@/hooks/use-admin'

import { useBillQuery } from '../hooks/use-bill-query'
import { periodRange, shiftPeriod, type BillUnit } from '../lib/period'
import type { BillQuery } from '../lib/search'

const route = getRouteApi('/_authenticated/bill-management/')

/** 不算「已筛选」的参数：标签、分页和明细的拆分开关。 */
const NON_FILTER_KEYS = new Set(['tab', 'page', 'pageSize', 'split'])

interface BillFilterBarProps<TData> {
  table: Table<TData>
  stats?: ReactNode
  actionStart?: ReactNode
}

interface BillFilterDraft {
  unit: BillUnit
  start: Date
  end: Date
  userId?: number
  model: string
  token: string
  channel: string
  rate: number
}

function draftFromQuery(query: BillQuery): BillFilterDraft {
  return {
    unit: query.unit,
    start: query.start,
    end: query.end,
    userId: query.userId,
    model: query.model ?? '',
    token: query.token ?? '',
    channel: query.channel ? String(query.channel) : '',
    rate: query.rate,
  }
}

/**
 * 账单筛选栏，样式与使用日志一致。输入框只改草稿，点搜索才写进 URL；
 * 日/周/月和 ‹ › 是翻看账期的快捷操作，选了立即生效（连同草稿一起提交）。
 */
export function BillFilterBar<TData>(props: BillFilterBarProps<TData>) {
  const { t } = useTranslation()
  const isAdmin = useIsAdmin()
  const navigate = route.useNavigate()
  const search = route.useSearch()
  const query = useBillQuery()
  const fetching = useIsFetching({ queryKey: ['bill'] })
  const [draft, setDraft] = useState(() => draftFromQuery(query))
  const [syncedQuery, setSyncedQuery] = useState(query)

  // URL 是唯一真源：前进后退、切换标签后，输入框回到 URL 上的值。
  if (syncedQuery !== query) {
    setSyncedQuery(query)
    setDraft(draftFromQuery(query))
  }

  const apply = (next: BillFilterDraft) => {
    const channel = Number(next.channel)
    const rate = normalizeExchangeRate(next.rate)
    navigate({
      search: (prev) => ({
        tab: prev.tab,
        pageSize: prev.pageSize,
        split: prev.split,
        unit: next.unit === 'day' ? undefined : next.unit,
        startTime: next.start.getTime(),
        endTime: next.end.getTime(),
        userId: isAdmin ? next.userId : undefined,
        model: next.model.trim() || undefined,
        token: next.token.trim() || undefined,
        channel:
          isAdmin && Number.isInteger(channel) && channel > 0
            ? channel
            : undefined,
        rate: rate === DEFAULT_EXCHANGE_RATE ? undefined : rate,
      }),
    })
  }

  const reset = () => {
    navigate({
      search: (prev) => ({
        tab: prev.tab,
        pageSize: prev.pageSize,
        split: prev.split,
      }),
    })
  }

  const changeUnit = (unit: BillUnit) => {
    apply({ ...draft, unit, ...periodRange(unit, new Date()) })
  }

  const shift = (step: 1 | -1) => {
    apply({ ...draft, ...shiftPeriod(draft.unit, draft.start, step) })
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter') apply(draft)
  }

  const unitItems = [
    { value: 'day', label: t('By day') },
    { value: 'week', label: t('By week') },
    { value: 'month', label: t('By month') },
  ]

  const unitField = (
    <LogsFilterField>
      <Select
        items={unitItems}
        value={draft.unit}
        onValueChange={(value) => {
          if (value) changeUnit(value as BillUnit)
        }}
      >
        <SelectTrigger size='sm' className='h-8' aria-label={t('Granularity')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {unitItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </LogsFilterField>
  )

  const rangeField = (
    <LogsFilterField wide>
      <div className='flex min-w-0 items-center gap-1'>
        <Button
          type='button'
          variant='outline'
          size='icon'
          className='size-8 shrink-0'
          aria-label={t('Previous period')}
          onClick={() => shift(-1)}
        >
          <ChevronLeft aria-hidden='true' />
        </Button>
        <CompactDateTimeRangePicker
          weekStartsOnMonday
          className='min-w-0 flex-1'
          start={draft.start}
          end={draft.end}
          onChange={(range) =>
            setDraft((prev) => ({
              ...prev,
              start: range.start ?? prev.start,
              end: range.end ?? prev.end,
            }))
          }
        />
        <Button
          type='button'
          variant='outline'
          size='icon'
          className='size-8 shrink-0'
          aria-label={t('Next period')}
          onClick={() => shift(1)}
        >
          <ChevronRight aria-hidden='true' />
        </Button>
      </div>
    </LogsFilterField>
  )

  const customerField = isAdmin ? (
    <LogsFilterField>
      <UserSelect
        aria-label={t('Customer')}
        value={draft.userId}
        placeholder={t('All customers')}
        clearLabel={t('All customers')}
        onChange={(user) => setDraft((prev) => ({ ...prev, userId: user?.id }))}
      />
    </LogsFilterField>
  ) : null

  const modelField = (
    <LogsFilterField>
      <LogsFilterInput
        aria-label={t('Model Name')}
        placeholder={t('Model Name')}
        value={draft.model}
        onChange={(e) =>
          setDraft((prev) => ({ ...prev, model: e.target.value }))
        }
        onKeyDown={handleKeyDown}
      />
    </LogsFilterField>
  )

  const tokenField = (
    <LogsFilterField>
      <LogsFilterInput
        aria-label={t('Token Name')}
        placeholder={t('Token Name')}
        value={draft.token}
        onChange={(e) =>
          setDraft((prev) => ({ ...prev, token: e.target.value }))
        }
        onKeyDown={handleKeyDown}
      />
    </LogsFilterField>
  )

  const channelField = isAdmin ? (
    <LogsFilterField>
      <LogsFilterInput
        aria-label={t('Channel ID')}
        placeholder={t('Channel ID')}
        inputMode='numeric'
        value={draft.channel}
        onChange={(e) =>
          setDraft((prev) => ({ ...prev, channel: e.target.value }))
        }
        onKeyDown={handleKeyDown}
      />
    </LogsFilterField>
  ) : null

  const rateField = (
    <LogsFilterField>
      <ExchangeRateInput
        aria-label={t('Exchange rate (USD to CNY)')}
        value={draft.rate}
        onChange={(rate) => setDraft((prev) => ({ ...prev, rate }))}
        onKeyDown={handleKeyDown}
      />
    </LogsFilterField>
  )

  const advancedCount = [
    query.token,
    isAdmin ? query.channel : undefined,
    query.rate === DEFAULT_EXCHANGE_RATE ? undefined : query.rate,
  ].filter((value) => value !== undefined).length
  const primaryCount = [isAdmin ? query.userId : undefined, query.model].filter(
    (value) => value !== undefined
  ).length
  const hasActiveFilters = Object.entries(search).some(
    ([key, value]) => value !== undefined && !NON_FILTER_KEYS.has(key)
  )

  return (
    <LogsFilterToolbar
      table={props.table}
      primaryFilters={
        <>
          {unitField}
          {rangeField}
          {customerField}
          {modelField}
        </>
      }
      advancedFilters={
        <>
          {tokenField}
          {channelField}
          {rateField}
        </>
      }
      advancedFilterCount={advancedCount}
      hasAdvancedActiveFilters={advancedCount > 0}
      mobilePinnedFilters={rangeField}
      mobileFilters={
        <>
          {unitField}
          {customerField}
          {modelField}
          {tokenField}
          {channelField}
          {rateField}
        </>
      }
      mobileFilterCount={primaryCount + advancedCount}
      stats={props.stats}
      actionStart={props.actionStart}
      hasActiveFilters={hasActiveFilters}
      onSearch={() => apply(draft)}
      searchLoading={fetching > 0}
      onReset={reset}
    />
  )
}
