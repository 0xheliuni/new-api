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
import { CircleCheck, CircleDashed, CircleX, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconBadge } from '@/components/ui/icon-badge'
import { Skeleton } from '@/components/ui/skeleton'
import { formatTimestamp } from '@/lib/format'

import type { OverallStatus } from '../types'

interface OverallBannerProps {
  status: OverallStatus
  generatedAt?: number
  loading?: boolean
}

export function OverallBanner(props: OverallBannerProps) {
  const { t } = useTranslation()

  if (props.loading) {
    return <Skeleton className='h-20 w-full rounded-xl' />
  }

  const states = {
    operational: {
      icon: CircleCheck,
      tone: 'success',
      label: t('All Systems Operational'),
    },
    degraded: {
      icon: TriangleAlert,
      tone: 'warning',
      label: t('Partially Degraded Performance'),
    },
    incident: {
      icon: CircleX,
      tone: 'destructive',
      label: t('Service Incident'),
    },
    unknown: {
      icon: CircleDashed,
      tone: 'neutral',
      label: t('No data available'),
    },
  } as const
  const { icon: Icon, tone, label } = states[props.status]

  return (
    <div
      data-testid='status-overall-banner'
      className='bg-card flex items-center gap-3 rounded-xl border p-4'
    >
      <IconBadge tone={tone} size='lg'>
        <Icon />
      </IconBadge>
      <div className='flex flex-col gap-1'>
        <span className='text-base font-semibold'>{label}</span>
        {props.generatedAt != null && (
          <span className='text-muted-foreground text-xs tabular-nums'>
            {t('Last updated:')} {formatTimestamp(props.generatedAt)}
          </span>
        )}
      </div>
    </div>
  )
}
