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
import { Gauge, HeartPulse, Timer, Zap } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { ChartCard } from '@/components/chart-card'
import { getTrendChartStyle } from '@/features/dashboard/lib/charts'
import { useChartTheme } from '@/lib/use-chart-theme'
import { VCHART_OPTION } from '@/lib/vchart'

import { metricDisplayValue, type MetricFormatter } from '../lib'
import type { AvailabilityMetric, AvailabilityMetricKey } from '../types'

interface MetricChartProps {
  metricKey: AvailabilityMetricKey
  metric: AvailabilityMetric
  hours: string[]
  title: string
  summary: string
  format: MetricFormatter
}

const METRIC_ICONS = {
  successRate: { icon: HeartPulse, tone: 'success' },
  ttft: { icon: Zap, tone: 'chart-2' },
  tps: { icon: Gauge, tone: 'chart-4' },
  latency: { icon: Timer, tone: 'warning' },
} as const

type ChartDatum = {
  hour: string
  series: string
  value: number | null
  isolated: boolean
}

export function MetricChart(props: MetricChartProps) {
  const { t } = useTranslation()
  const { resolvedTheme, themeReady } = useChartTheme()
  const bestLabel = t('Best')
  const { metricKey, metric, hours, format } = props
  const { icon: Icon, tone } = METRIC_ICONS[metricKey]

  const spec = useMemo(() => {
    // Draw the dashed envelope on top of the lines it follows.
    const series = [...metric.lines, { name: bestLabel, points: metric.best }]
    // Keep empty hours on the time axis. Only isolated samples need markers:
    // without an adjacent point they have no line segment to hover.
    const values: ChartDatum[] = series.flatMap(({ name, points }) =>
      hours.map((hour, i) => ({
        hour,
        series: name,
        value: metricDisplayValue(metricKey, points[i]),
        isolated:
          points[i] != null && points[i - 1] == null && points[i + 1] == null,
      }))
    )
    if (!values.some((d) => d.value !== null)) return null

    const style = getTrendChartStyle([
      bestLabel,
      ...metric.lines.map((line) => line.name),
    ])
    const tooltip = {
      title: { value: (datum: ChartDatum) => datum.hour },
      content: [
        {
          key: (datum: ChartDatum) => datum.series,
          value: (datum: ChartDatum) => format(datum.value),
        },
      ],
    }

    return {
      ...style,
      data: [{ id: `availability-${metricKey}`, values }],
      xField: 'hour',
      yField: 'value',
      seriesField: 'series',
      invalidType: 'break',
      legends: { ...style.legends, maxRow: 2, item: { maxWidth: 155 } },
      line: {
        style: {
          ...style.line.style,
          lineDash: (datum: ChartDatum) =>
            datum.series === bestLabel ? [6, 4] : [0],
        },
      },
      point: {
        visible: values.some((d) => d.isolated),
        style: { size: 6, visible: (datum: ChartDatum) => datum.isolated },
      },
      axes: [
        {
          orient: 'bottom',
          sampling: true,
          label: {
            autoHide: true,
            autoRotate: false,
            lastVisible: true,
            minGap: 20,
          },
        },
        {
          orient: 'left',
          ...(metricKey === 'successRate' && {
            zero: false,
            softMin: 95,
            max: 100,
          }),
          label: { formatMethod: format, lastVisible: true },
        },
      ],
      tooltip: { dimension: tooltip, mark: tooltip },
      theme: resolvedTheme === 'dark' ? 'dark' : 'light',
      background: 'transparent',
      animation: false,
    }
  }, [metric, hours, metricKey, bestLabel, format, resolvedTheme])

  return (
    <ChartCard
      compact
      icon={<Icon />}
      tone={tone}
      title={props.title}
      summary={
        <>
          <span className='text-muted-foreground mr-1.5 text-xs font-normal max-sm:sr-only'>
            {t('Current')}
          </span>
          {props.summary}
        </>
      }
      isEmpty={!spec}
    >
      {themeReady && spec && (
        <VChart key={resolvedTheme} spec={spec} option={VCHART_OPTION} />
      )}
    </ChartCard>
  )
}
