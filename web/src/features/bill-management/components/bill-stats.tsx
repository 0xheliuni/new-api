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

import { formatCny, formatUsd } from '@/features/cost/lib'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

interface BillStatsProps {
  amountUsd: number
  amountCny: number
  requests: number
}

/** 本期应付（美元 / 人民币）与请求数。 */
export function BillStats(props: BillStatsProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  return (
    <div className='text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs'>
      <span>
        {t('Amount payable')}:{' '}
        <span className='text-foreground font-semibold tabular-nums'>
          {formatUsd(props.amountUsd, 6)}
        </span>{' '}
        / {formatCny(props.amountCny, 6)}
      </span>
      <span>
        {t('Requests')}:{' '}
        <span className='tabular-nums'>
          {formatNumber(props.requests, locale)}
        </span>
      </span>
    </div>
  )
}
