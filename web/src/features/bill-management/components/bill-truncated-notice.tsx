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
import { TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

/** 命中行数上限（默认 100 万行）时提示金额可能偏低，缩小时间范围可避免。 */
export function BillTruncatedNotice() {
  const { t } = useTranslation()
  return (
    <p
      role='status'
      className='text-destructive flex items-center gap-1.5 text-xs'
    >
      <TriangleAlert aria-hidden='true' className='size-3.5 shrink-0' />
      {t(
        'The bill reached the row limit; amounts may be lower than actual. Narrow the time range.'
      )}
    </p>
  )
}
