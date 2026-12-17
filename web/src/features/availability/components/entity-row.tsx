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

import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import { deriveOverallStatus, METRIC_KEYS, STATUS_DOTS } from '../lib'
import type { AvailabilityEntity, AvailabilityMetricKey } from '../types'

interface EntityRowProps {
  entity: AvailabilityEntity
  summary: Record<AvailabilityMetricKey, string>
}

export function EntityRow(props: EntityRowProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const status = deriveOverallStatus([props.entity])
  const labels = {
    successRate: t('Success Rate'),
    ttft: t('TTFT'),
    tps: t('TPS'),
    latency: t('Latency'),
  }

  return (
    <span className='flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4'>
      <span className='flex min-w-0 items-center gap-2.5'>
        <span
          className={cn('size-2 shrink-0 rounded-full', STATUS_DOTS[status])}
          aria-hidden
        />
        <span className='flex min-w-0 flex-col gap-0.5'>
          <span className='truncate font-semibold' title={props.entity.name}>
            {props.entity.name}
          </span>
          <span className='text-muted-foreground text-xs font-normal tabular-nums'>
            {t('{{count}} requests / 24h', {
              count: formatNumber(props.entity.requests, locale),
            })}
          </span>
        </span>
      </span>
      {/* Expanded cards display the same readings next to their titles. */}
      <span className='grid grid-cols-2 gap-x-3 gap-y-2 text-xs tabular-nums group-aria-expanded/accordion-trigger:hidden min-[400px]:grid-cols-4 sm:ml-auto sm:shrink-0 sm:gap-x-5'>
        {METRIC_KEYS.map((key) => (
          <span key={key} className='flex flex-col gap-0.5 sm:items-end'>
            <span className='text-muted-foreground text-[11px] font-normal'>
              {labels[key]}
            </span>
            <span>{props.summary[key]}</span>
          </span>
        ))}
      </span>
    </span>
  )
}
