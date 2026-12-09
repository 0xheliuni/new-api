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

/** 右对齐的数值列：金额、折扣、计数。表头与单元格一起右对齐，双行金额才不会和表头错位。 */
const NUMERIC_COLUMN_IDS: ReadonlySet<string> = new Set([
  'credit_limit',
  'list_amount',
  'discount',
  'amount',
  'paid',
  'pending',
  'remaining',
  'requests',
  'prompt_tokens',
  'completion_tokens',
  'cache_read_tokens',
  'cache_creation_tokens',
])

/** 账单三张表共用的列对齐：数值列右对齐，其余保持默认。 */
export function billColumnClassName(
  columnId: string,
  kind: 'header' | 'cell'
): string | undefined {
  if (!NUMERIC_COLUMN_IDS.has(columnId)) return undefined
  return kind === 'header' ? 'text-right' : 'text-right tabular-nums'
}
