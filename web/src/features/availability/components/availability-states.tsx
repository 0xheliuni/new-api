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

import { EmptyState } from '@/components/empty-state'
import { Skeleton } from '@/components/ui/skeleton'

/** 折叠列表的加载骨架，条数与常见实体数量接近。 */
export function AvailabilitySkeleton() {
  return (
    <div className='flex flex-col gap-3'>
      {['s1', 's2', 's3', 's4'].map((key) => (
        <Skeleton key={key} className='h-16 w-full rounded-xl' />
      ))}
    </div>
  )
}

interface AvailabilityEmptyProps {
  /** 后端采集开关关闭时展示不同的文案，避免误认为「没有流量」。 */
  metricsDisabled?: boolean
}

export function AvailabilityEmpty({ metricsDisabled }: AvailabilityEmptyProps) {
  const { t } = useTranslation()

  return (
    <EmptyState
      bordered
      title={
        metricsDisabled
          ? t('Performance metrics collection is disabled')
          : t('No availability data yet')
      }
      description={
        metricsDisabled
          ? t(
              'Enable performance metrics collection in system settings to start recording availability data'
            )
          : t('Availability data appears once requests have been relayed')
      }
    />
  )
}
