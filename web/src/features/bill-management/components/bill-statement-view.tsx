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
import type { ColumnDef } from '@tanstack/react-table'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DataTablePage, useDataTable } from '@/components/data-table'
import { MoneyDualCell } from '@/features/cost/components/money-dual-cell'
import { useMoneyPrimaryCurrency } from '@/features/cost/lib'
import { useIsAdmin } from '@/hooks/use-admin'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import { getBillStatement, type BillStatementLine } from '../api'
import { useBillQuery } from '../hooks/use-bill-query'
import { billColumnClassName } from '../lib/columns'
import { toBillQueryParams } from '../lib/search'
import { BillAccountCard } from './bill-account-card'
import { BillDiscountCell } from './bill-discount-cell'
import { BillFilterBar } from './bill-filter-bar'
import { BillStats } from './bill-stats'
import { BillTruncatedNotice } from './bill-truncated-notice'
import { CustomerAccountDialog } from './customer-account-dialog'

/** 模型表的一行；最后一行是合计。 */
interface StatementRow {
  key: string
  line: BillStatementLine
  isTotal: boolean
}

/** 一个客户的汇总账单：账户卡片 + 各模型的刊例金额、折扣与应付金额（末行合计）。 */
export function BillStatementView() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const primary = useMoneyPrimaryCurrency()
  const isAdmin = useIsAdmin()
  const query = useBillQuery()
  const [accountOpen, setAccountOpen] = useState(false)

  const params = toBillQueryParams(query, isAdmin)
  const statement = useQuery({
    queryKey: ['bill', 'statement', isAdmin, params],
    queryFn: () => getBillStatement(params, isAdmin),
    placeholderData: (previous) => previous,
  })

  const rows = useMemo<StatementRow[]>(() => {
    const models = statement.data?.period.models ?? []
    if (!statement.data || models.length === 0) return []
    return [
      ...models.map((line) => ({
        key: `model-${line.model_name ?? ''}`,
        line,
        isTotal: false,
      })),
      { key: 'total', line: statement.data.period.total, isTotal: true },
    ]
  }, [statement.data])

  const columns = useMemo<ColumnDef<StatementRow>[]>(() => {
    const money = (amount: number) => (
      <MoneyDualCell
        amount={amount}
        native='usd'
        primary={primary}
        exchangeRate={query.rate}
        maximumFractionDigits={6}
      />
    )
    const count = (value: number) => (
      <span className='tabular-nums'>{formatNumber(value, locale)}</span>
    )
    return [
      {
        id: 'model',
        header: t('Model'),
        cell: ({ row }) =>
          row.original.isTotal ? t('Total') : row.original.line.model_name,
      },
      {
        id: 'requests',
        header: t('Requests'),
        cell: ({ row }) => count(row.original.line.request_count),
      },
      {
        id: 'prompt_tokens',
        header: t('Prompt Tokens'),
        cell: ({ row }) => count(row.original.line.prompt_tokens),
      },
      {
        id: 'completion_tokens',
        header: t('Completion Tokens'),
        cell: ({ row }) => count(row.original.line.completion_tokens),
      },
      {
        id: 'list_amount',
        header: t('List amount'),
        cell: ({ row }) => money(row.original.line.list_amount_usd),
      },
      {
        id: 'discount',
        header: t('Discount ratio'),
        cell: ({ row }) => (
          <BillDiscountCell
            ratio={row.original.line.discount_ratio}
            source={row.original.line.ratio_source}
          />
        ),
      },
      {
        id: 'amount',
        header: t('Amount payable'),
        cell: ({ row }) => money(row.original.line.amount_usd),
      },
    ]
  }, [t, locale, primary, query.rate])

  const { table } = useDataTable({
    data: rows,
    columns,
    withPaginationRowModel: false,
    getRowId: (row) => row.key,
  })

  const data = statement.data
  return (
    <>
      <DataTablePage
        table={table}
        columns={columns}
        isLoading={statement.isLoading}
        isFetching={statement.isFetching}
        emptyTitle={t('No bill data')}
        skeletonKeyPrefix='bill-statement-skeleton'
        getColumnClassName={billColumnClassName}
        showPagination={false}
        getRowClassName={(row) =>
          row.original.isTotal ? 'bg-muted/40 font-medium' : undefined
        }
        toolbar={
          <div className='space-y-3'>
            {data?.truncated && <BillTruncatedNotice />}
            <BillFilterBar
              table={table}
              stats={
                data && (
                  <BillStats
                    amountUsd={data.period.total.amount_usd}
                    amountCny={data.period.total.amount_cny}
                    requests={data.period.total.request_count}
                  />
                )
              }
            />
            {data && (
              <BillAccountCard
                statement={data}
                canManage={isAdmin}
                onManage={() => setAccountOpen(true)}
              />
            )}
          </div>
        }
      />
      {isAdmin && data && (
        <CustomerAccountDialog
          open={accountOpen}
          onOpenChange={setAccountOpen}
          user={{ id: data.customer.id, username: data.customer.username }}
        />
      )}
    </>
  )
}
