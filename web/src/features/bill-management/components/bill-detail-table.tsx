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
import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import type { ColumnDef } from '@tanstack/react-table'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { DataTablePage, useDataTable } from '@/components/data-table'
import { Switch } from '@/components/ui/switch'
import { MoneyDualCell } from '@/features/cost/components/money-dual-cell'
import { useMoneyPrimaryCurrency } from '@/features/cost/lib'
import { useIsAdmin } from '@/hooks/use-admin'
import { useTableUrlState } from '@/hooks/use-table-url-state'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import {
  getBillSummary,
  type BillPeriodTotal,
  type BillSummaryItem,
  type BillSummaryParams,
} from '../api'
import { useBillQuery } from '../hooks/use-bill-query'
import { billColumnClassName } from '../lib/columns'
import { toBillQueryParams } from '../lib/search'
import { BillDiscountCell } from './bill-discount-cell'
import { BillFilterBar } from './bill-filter-bar'
import { BillStats } from './bill-stats'
import { BillTruncatedNotice } from './bill-truncated-notice'

const route = getRouteApi('/_authenticated/bill-management/')

/** 明细表的一行：一条账单明细，或时段结束处的小计。 */
type BillDetailRow =
  | { kind: 'item'; key: string; item: BillSummaryItem }
  | { kind: 'subtotal'; key: string; date: string; total: BillPeriodTotal }

/** 时段的最后一行后面插一行小计（取接口给的 bucket_total）；时段跨页时小计在时段结束的那一页。 */
function toDetailRows(items: BillSummaryItem[]): BillDetailRow[] {
  return items.flatMap((item, index): BillDetailRow[] => {
    const row: BillDetailRow = { kind: 'item', key: `item-${index}`, item }
    if (!item.bucket_end || !item.bucket_total) return [row]
    return [
      row,
      {
        kind: 'subtotal',
        key: `subtotal-${index}`,
        date: item.date,
        total: item.bucket_total,
      },
    ]
  })
}

/** 明细行和小计行共有的金额与用量。 */
function figuresOf(row: BillDetailRow): BillPeriodTotal {
  return row.kind === 'item' ? row.item : row.total
}

interface DetailColumnOptions {
  showCustomer: boolean
  showToken: boolean
  showChannel: boolean
  exchangeRate: number
}

function useBillDetailColumns(
  options: DetailColumnOptions
): ColumnDef<BillDetailRow>[] {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const primary = useMoneyPrimaryCurrency()

  return useMemo(() => {
    const money = (amount: number) => (
      <MoneyDualCell
        amount={amount}
        native='usd'
        primary={primary}
        exchangeRate={options.exchangeRate}
        maximumFractionDigits={6}
      />
    )
    const count = (value: number) => (
      <span className='tabular-nums'>{formatNumber(value, locale)}</span>
    )
    const itemText = (
      row: BillDetailRow,
      text: (item: BillSummaryItem) => string | number
    ) => (row.kind === 'item' ? text(row.item) : '')

    const columns: ColumnDef<BillDetailRow>[] = [
      {
        id: 'date',
        header: t('Date'),
        cell: ({ row }) =>
          row.original.kind === 'item'
            ? row.original.item.date
            : `${t('Subtotal')} · ${row.original.date}`,
      },
    ]
    if (options.showCustomer) {
      columns.push({
        id: 'customer',
        header: t('Customer'),
        cell: ({ row }) => itemText(row.original, (item) => item.username),
      })
    }
    columns.push({
      id: 'model',
      header: t('Model'),
      cell: ({ row }) => itemText(row.original, (item) => item.model_name),
    })
    if (options.showToken) {
      columns.push({
        id: 'token',
        header: t('Token Name'),
        cell: ({ row }) =>
          itemText(row.original, (item) => item.token_name || '-'),
      })
    }
    if (options.showChannel) {
      columns.push({
        id: 'channel',
        header: t('Channel ID'),
        cell: ({ row }) =>
          itemText(row.original, (item) => item.channel_id ?? '-'),
      })
    }
    columns.push(
      {
        id: 'requests',
        header: t('Requests'),
        cell: ({ row }) => count(figuresOf(row.original).request_count),
      },
      {
        id: 'prompt_tokens',
        header: t('Prompt Tokens'),
        cell: ({ row }) => count(figuresOf(row.original).prompt_tokens),
      },
      {
        id: 'completion_tokens',
        header: t('Completion Tokens'),
        cell: ({ row }) => count(figuresOf(row.original).completion_tokens),
      },
      {
        id: 'cache_read_tokens',
        header: t('Cache Read Tokens'),
        cell: ({ row }) => count(figuresOf(row.original).cache_read_tokens),
      },
      {
        id: 'cache_creation_tokens',
        header: t('Cache Creation Tokens'),
        cell: ({ row }) => count(figuresOf(row.original).cache_creation_tokens),
      },
      {
        id: 'list_amount',
        header: t('List amount'),
        cell: ({ row }) => money(figuresOf(row.original).list_amount_usd),
      },
      {
        id: 'discount',
        header: t('Discount ratio'),
        cell: ({ row }) => (
          <BillDiscountCell
            ratio={figuresOf(row.original).discount_ratio}
            source={
              row.original.kind === 'item'
                ? row.original.item.ratio_source
                : undefined
            }
          />
        ),
      },
      {
        id: 'amount',
        header: t('Amount payable'),
        cell: ({ row }) => money(figuresOf(row.original).amount_usd),
      }
    )
    return columns
  }, [
    t,
    locale,
    primary,
    options.exchangeRate,
    options.showCustomer,
    options.showToken,
    options.showChannel,
  ])
}

/** 明细账单：每行 = 时段 × 模型（未选客户时多一列客户），时段结束处带小计。 */
export function BillDetailTable() {
  const { t } = useTranslation()
  const isAdmin = useIsAdmin()
  const navigate = route.useNavigate()
  const search = route.useSearch()
  const query = useBillQuery()
  const { pagination, onPaginationChange, ensurePageInRange } =
    useTableUrlState({
      search,
      navigate,
      pagination: { defaultPage: 1, defaultPageSize: 20 },
    })

  const params: BillSummaryParams = {
    ...toBillQueryParams(query, isAdmin),
    granularity: query.unit,
    bill_mode: query.split ? 'internal' : 'external',
  }
  const page = pagination.pageIndex + 1
  const summary = useQuery({
    queryKey: ['bill', 'summary', isAdmin, params, page, pagination.pageSize],
    queryFn: () => getBillSummary(params, isAdmin, page, pagination.pageSize),
    placeholderData: (previous) => previous,
  })

  const rows = useMemo(
    () => toDetailRows(summary.data?.items ?? []),
    [summary.data]
  )
  const columns = useBillDetailColumns({
    showCustomer: isAdmin && query.userId === undefined,
    showToken: query.split,
    showChannel: isAdmin && query.split,
    exchangeRate: query.rate,
  })
  const { table } = useDataTable({
    data: rows,
    columns,
    pagination,
    onPaginationChange,
    manualPagination: true,
    totalCount: summary.data?.total ?? 0,
    ensurePageInRange,
    getRowId: (row) => row.key,
  })

  const totals = summary.data?.summary
  const splitLabel = isAdmin
    ? t('Split by token and channel')
    : t('Split by token')

  return (
    <DataTablePage
      table={table}
      columns={columns}
      isLoading={summary.isLoading}
      isFetching={summary.isFetching}
      emptyTitle={t('No bill data')}
      skeletonKeyPrefix='bill-detail-skeleton'
      getColumnClassName={billColumnClassName}
      getRowClassName={(row) =>
        row.original.kind === 'subtotal' ? 'bg-muted/40 font-medium' : undefined
      }
      toolbar={
        <div className='space-y-2'>
          {summary.data?.truncated && <BillTruncatedNotice />}
          <BillFilterBar
            table={table}
            stats={
              totals && (
                <BillStats
                  amountUsd={totals.total_amount_usd}
                  amountCny={totals.total_amount_cny}
                  requests={totals.total_request_count}
                />
              )
            }
            actionStart={
              <div className='text-muted-foreground flex items-center gap-2 text-sm'>
                <Switch
                  size='sm'
                  aria-label={splitLabel}
                  checked={query.split}
                  onCheckedChange={(checked) =>
                    navigate({
                      search: (prev) => ({
                        ...prev,
                        split: checked || undefined,
                        page: undefined,
                      }),
                    })
                  }
                />
                <span aria-hidden='true'>{splitLabel}</span>
              </div>
            }
          />
        </div>
      }
    />
  )
}
