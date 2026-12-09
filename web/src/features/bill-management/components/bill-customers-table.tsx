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
import { Button } from '@/components/ui/button'
import { MoneyDualCell } from '@/features/cost/components/money-dual-cell'
import { useMoneyPrimaryCurrency } from '@/features/cost/lib'
import { useTableUrlState } from '@/hooks/use-table-url-state'

import { getBillCustomers, type BillCustomerRow } from '../api'
import { useBillQuery } from '../hooks/use-bill-query'
import { billColumnClassName } from '../lib/columns'
import { toBillQueryParams } from '../lib/search'
import { SettlementBadge } from './bill-account-card'
import { BillDiscountCell } from './bill-discount-cell'
import { BillFilterBar } from './bill-filter-bar'
import { BillStats } from './bill-stats'
import { BillTruncatedNotice } from './bill-truncated-notice'

const route = getRouteApi('/_authenticated/bill-management/')

/** 管理员没选客户时的客户汇总：本期金额 + 截至结束时间的账户金额，点客户名进入他的汇总账单。 */
export function BillCustomersTable() {
  const { t } = useTranslation()
  const primary = useMoneyPrimaryCurrency()
  const navigate = route.useNavigate()
  const search = route.useSearch()
  const query = useBillQuery()
  const { pagination, onPaginationChange, ensurePageInRange } =
    useTableUrlState({
      search,
      navigate,
      pagination: { defaultPage: 1, defaultPageSize: 20 },
    })

  const params = toBillQueryParams(query, true)
  const page = pagination.pageIndex + 1
  const customers = useQuery({
    queryKey: ['bill', 'customers', params, page, pagination.pageSize],
    queryFn: () => getBillCustomers(params, page, pagination.pageSize),
    placeholderData: (previous) => previous,
  })

  const columns = useMemo<ColumnDef<BillCustomerRow>[]>(() => {
    const money = (amount: number | undefined, className?: string) =>
      amount === undefined ? (
        '-'
      ) : (
        <MoneyDualCell
          amount={amount}
          native='usd'
          primary={primary}
          exchangeRate={query.rate}
          maximumFractionDigits={6}
          primaryClassName={className}
        />
      )
    return [
      {
        id: 'customer',
        header: t('Customer'),
        cell: ({ row }) => (
          <Button
            type='button'
            variant='link'
            className='h-auto p-0 text-start'
            onClick={() =>
              navigate({
                search: (prev) => ({
                  ...prev,
                  userId: row.original.customer.id,
                  page: undefined,
                }),
              })
            }
          >
            <span className='flex flex-col items-start'>
              <span className='font-medium'>
                {row.original.customer.username}
              </span>
              <span className='text-muted-foreground text-xs'>
                {row.original.customer.display_name} · #
                {row.original.customer.id}
              </span>
            </span>
          </Button>
        ),
      },
      {
        id: 'settlement',
        header: t('Settlement'),
        cell: ({ row }) => (
          <SettlementBadge type={row.original.settlement_type} />
        ),
      },
      {
        id: 'credit_limit',
        header: t('Credit limit'),
        cell: ({ row }) =>
          row.original.settlement_type === 'credit'
            ? money(row.original.credit_limit_usd)
            : '-',
      },
      {
        id: 'list_amount',
        header: t('List amount'),
        cell: ({ row }) => money(row.original.period.list_amount_usd),
      },
      {
        id: 'discount',
        header: t('Discount ratio'),
        cell: ({ row }) => (
          <BillDiscountCell
            ratio={row.original.period.discount_ratio}
            source={row.original.period.ratio_source}
          />
        ),
      },
      {
        id: 'amount',
        header: t('Amount payable'),
        cell: ({ row }) => money(row.original.period.amount_usd),
      },
      {
        id: 'paid',
        header: t('Paid'),
        cell: ({ row }) => money(row.original.totals?.paid_usd),
      },
      {
        id: 'pending',
        header: t('Amount due'),
        cell: ({ row }) => money(row.original.totals?.pending_usd),
      },
      {
        id: 'remaining',
        header: t('Remaining'),
        cell: ({ row }) => {
          const remaining = row.original.totals?.remaining_usd
          const overdrawn = remaining !== undefined && remaining < 0
          return money(
            remaining,
            overdrawn ? 'text-destructive font-semibold' : undefined
          )
        },
      },
    ]
  }, [t, primary, query.rate, navigate])

  const { table } = useDataTable({
    data: customers.data?.items ?? [],
    columns,
    pagination,
    onPaginationChange,
    manualPagination: true,
    totalCount: customers.data?.total ?? 0,
    ensurePageInRange,
    getRowId: (row) => String(row.customer.id),
  })

  const summary = customers.data?.summary
  return (
    <DataTablePage
      table={table}
      columns={columns}
      isLoading={customers.isLoading}
      isFetching={customers.isFetching}
      emptyTitle={t('No bill data')}
      skeletonKeyPrefix='bill-customers-skeleton'
      getColumnClassName={billColumnClassName}
      toolbar={
        <div className='space-y-2'>
          {customers.data?.truncated && <BillTruncatedNotice />}
          <BillFilterBar
            table={table}
            stats={
              summary && (
                <BillStats
                  amountUsd={summary.amount_usd}
                  amountCny={summary.amount_cny}
                  requests={summary.request_count}
                />
              )
            }
          />
        </div>
      }
    />
  )
}
