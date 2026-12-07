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
/** 「×0.80」样式的折扣；locale 由调用方先经 toIntlLocale 转换。 */
export function formatDiscount(
  ratio: number | null | undefined,
  locale?: string
): string {
  if (ratio == null || !Number.isFinite(ratio)) return '-'
  const text = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(ratio)
  return `×${text}`
}

/** 折扣来源的文案键；没有倍率信息时为 null。 */
export function ratioSourceLabelKey(source: string): string | null {
  switch (source) {
    case 'group':
      return 'Group ratio'
    case 'dedicated':
      return 'Dedicated ratio'
    case 'mixed':
      return 'Multiple ratios'
    default:
      return null
  }
}

/** 结算方式的文案键。 */
export function settlementLabelKey(type: string | undefined): string {
  if (type === 'credit') return 'Credit'
  if (type === 'prepaid') return 'Prepaid'
  return 'Not set'
}
