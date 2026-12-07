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

import { formatDiscount, ratioSourceLabelKey } from '../lib/format'

interface BillDiscountCellProps {
  ratio: number | null | undefined
  /** 折扣来源；小计行不传。 */
  source?: string
}

/** 「×0.80 分组倍率」：折扣加来源；刊例为 0 时折扣显示「-」。 */
export function BillDiscountCell(props: BillDiscountCellProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const sourceKey = props.source ? ratioSourceLabelKey(props.source) : null
  return (
    <span className='inline-flex items-baseline gap-1.5 whitespace-nowrap tabular-nums'>
      <span>{formatDiscount(props.ratio, locale)}</span>
      {sourceKey && (
        <span className='text-muted-foreground text-xs'>{t(sourceKey)}</span>
      )}
    </span>
  )
}
