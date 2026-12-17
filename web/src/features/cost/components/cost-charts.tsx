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
import { VChart } from '@visactor/react-vchart'
import { BarChart3, LineChart } from 'lucide-react'
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { ChartCard } from '@/components/chart-card'
import { useChartTheme } from '@/lib/use-chart-theme'
import { VCHART_OPTION } from '@/lib/vchart'

import { buildCostStackSpec, buildCostTrendSpec } from '../chart-specs'
import { getThemeBackgroundColor, useCostCurrency } from '../lib'
import type { CostGranularity, CostOverview } from '../types'

interface CostChartsProps {
  overview?: CostOverview
  loading?: boolean
}

export function CostCharts({ overview, loading }: CostChartsProps) {
  const { t } = useTranslation()
  const { resolvedTheme, themeReady } = useChartTheme()
  const currency = useCostCurrency()

  const revenueLabel = t('Revenue')
  const costLabel = t('Upstream Cost')
  const profitLabel = t('Profit')
  const otherLabel = t('Other')
  const totalLabel = t('Total:')

  const granularity: CostGranularity = overview?.granularity ?? 'day'
  // Trend/stack points carry CNY only (revenue_cny = revenue_usd × query rate,
  // cost_cny = list × channel ratio). Convert each once into the display
  // currency so the axis agrees with the table.
  const queryRate = overview?.exchange_rate ?? 0
  const toDisplay = useCallback(
    (cny: number) => currency.fromCny(cny, queryRate),
    [currency, queryRate]
  )

  const trendSpec = useMemo(
    () =>
      buildCostTrendSpec({
        points: overview?.trend ?? [],
        granularity,
        labels: { revenue: revenueLabel, cost: costLabel, profit: profitLabel },
        toDisplay,
        formatMoney: currency.format,
      }),
    [
      overview?.trend,
      granularity,
      revenueLabel,
      costLabel,
      profitLabel,
      toDisplay,
      currency,
    ]
  )

  // Read on every render: the themed background changes with the theme, and
  // the stack spec below rebuilds when it does.
  const gapStroke = getThemeBackgroundColor()
  const stackSpec = useMemo(
    () =>
      buildCostStackSpec({
        points: overview?.cost_stack ?? [],
        granularity,
        otherLabel,
        totalLabel,
        gapStroke,
        toDisplay,
        formatMoney: currency.format,
      }),
    [
      overview?.cost_stack,
      granularity,
      otherLabel,
      totalLabel,
      gapStroke,
      toDisplay,
      currency,
    ]
  )

  const chartKey = [
    resolvedTheme,
    loading ? 'loading' : 'ready',
    granularity,
    currency.symbol,
    overview?.trend?.length ?? 0,
    overview?.cost_stack?.length ?? 0,
  ].join('-')

  const chartsReady = themeReady && !loading
  const trendEmpty = chartsReady && !(overview?.trend?.length ?? 0)
  const stackEmpty = chartsReady && !(overview?.cost_stack?.length ?? 0)
  const totals = !loading && overview ? overview.totals : undefined

  return (
    <div className='flex flex-col gap-4'>
      <ChartCard
        icon={<LineChart />}
        tone='chart-4'
        title={t('Revenue / Cost / Profit Trend')}
        summary={
          totals
            ? `${t('Total profit:')} ${currency.format(toDisplay(totals.profit_cny))}`
            : ''
        }
        isEmpty={trendEmpty}
      >
        {chartsReady && (
          <VChart
            key={`trend-${chartKey}`}
            spec={{
              ...trendSpec,
              theme: resolvedTheme === 'dark' ? 'dark' : 'light',
              background: 'transparent',
            }}
            option={VCHART_OPTION}
          />
        )}
      </ChartCard>

      <ChartCard
        icon={<BarChart3 />}
        tone='chart-2'
        title={t('Cost by Channel')}
        summary={
          totals
            ? `${totalLabel} ${currency.format(toDisplay(totals.cost_cny))}`
            : ''
        }
        isEmpty={stackEmpty}
      >
        {chartsReady && (
          <VChart
            key={`stack-${chartKey}`}
            spec={{
              ...stackSpec,
              theme: resolvedTheme === 'dark' ? 'dark' : 'light',
              background: 'transparent',
            }}
            option={VCHART_OPTION}
          />
        )}
      </ChartCard>
    </div>
  )
}
