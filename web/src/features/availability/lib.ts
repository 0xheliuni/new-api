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
import type {
  AvailabilityEntity,
  AvailabilityMetricKey,
  OverallStatus,
} from './types'

/** 成功率阈值：≥99 正常，≥95 降级，其余故障。 */
const OPERATIONAL_THRESHOLD = 99
const DEGRADED_THRESHOLD = 95

/** 按最低成功率推导状态；没有近期样本时显示未知。 */
export function deriveOverallStatus(
  entities: AvailabilityEntity[]
): OverallStatus {
  const rates = entities
    .map((e) => e.current.successRatePct)
    .filter((v): v is number => Number.isFinite(v))

  if (rates.length === 0) return 'unknown'

  const worst = Math.min(...rates)
  if (worst >= OPERATIONAL_THRESHOLD) return 'operational'
  if (worst >= DEGRADED_THRESHOLD) return 'degraded'
  return 'incident'
}

export const STATUS_DOTS: Record<OverallStatus, string> = {
  operational: 'bg-success',
  degraded: 'bg-warning',
  incident: 'bg-destructive',
  unknown: 'bg-muted-foreground',
}

/** 指标展示顺序，与后端 map 键一致。 */
export const METRIC_KEYS: AvailabilityMetricKey[] = [
  'successRate',
  'ttft',
  'tps',
  'latency',
]

/** Convert API milliseconds once, before plotting or formatting a value. */
export function metricDisplayValue(
  metric: AvailabilityMetricKey,
  value: number | null
): number | null {
  if (value == null || !Number.isFinite(value)) return null
  return metric === 'ttft' || metric === 'latency' ? value / 1000 : value
}

export type MetricFormatter = (value: number | null) => string

/** Preserve millisecond precision in seconds and the fixed precision of rates. */
export function createMetricFormatters(
  locale: string | undefined,
  secondsUnit: string
): Record<AvailabilityMetricKey, MetricFormatter> {
  const seconds = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 })
  const rate = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  const tps = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })
  const duration: MetricFormatter = (value) =>
    value === null ? '—' : `${seconds.format(value)} ${secondsUnit}`
  return {
    ttft: duration,
    latency: duration,
    successRate: (value) => (value === null ? '—' : `${rate.format(value)}%`),
    tps: (value) => (value === null ? '—' : tps.format(value)),
  }
}
