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
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { IconBadge, type IconBadgeTone } from '@/components/ui/icon-badge'
import { cn } from '@/lib/utils'

interface ChartCardProps {
  icon: ReactNode
  tone: IconBadgeTone
  title: string
  summary: ReactNode
  isEmpty: boolean
  compact?: boolean
  children: ReactNode
}

export function ChartCard(props: ChartCardProps) {
  const { t } = useTranslation()

  return (
    <div className='bg-card min-w-0 overflow-hidden rounded-lg border'>
      <div className='flex w-full items-center gap-2 border-b px-3 py-2 sm:px-5 sm:py-3'>
        <IconBadge tone={props.tone} size='sm'>
          {props.icon}
        </IconBadge>
        <h3 className='text-sm font-semibold'>{props.title}</h3>
        {props.summary && (
          <span
            className={cn(
              'text-muted-foreground text-xs tabular-nums',
              props.compact &&
                'text-foreground ml-auto text-sm font-semibold whitespace-nowrap'
            )}
          >
            {props.summary}
          </span>
        )}
      </div>
      <div
        className={cn(
          'p-1.5 sm:p-2',
          props.compact ? 'h-56 sm:h-64' : 'h-[300px] sm:h-96'
        )}
      >
        {props.isEmpty ? (
          <div className='text-muted-foreground flex h-full items-center justify-center text-sm'>
            {t('No data available')}
          </div>
        ) : (
          props.children
        )}
      </div>
    </div>
  )
}
