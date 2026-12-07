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
import dayjs from '@/lib/dayjs'

export type BillUnit = 'day' | 'week' | 'month'

export type BillRange = { start: Date; end: Date }

/** 包含 anchor 的那一天、那一周（周一到周日）或那个月，两端包含。 */
export function periodRange(unit: BillUnit, anchor: Date): BillRange {
  const day = dayjs(anchor)
  if (unit === 'month') {
    return {
      start: day.startOf('month').toDate(),
      end: day.endOf('month').toDate(),
    }
  }
  if (unit === 'week') {
    const monday = day.subtract((day.day() + 6) % 7, 'day').startOf('day')
    return {
      start: monday.toDate(),
      end: monday.add(6, 'day').endOf('day').toDate(),
    }
  }
  return { start: day.startOf('day').toDate(), end: day.endOf('day').toDate() }
}

/** ‹ › 按当前单位前后移动一段：取开始时间移动一个单位后所在的那一段。 */
export function shiftPeriod(
  unit: BillUnit,
  start: Date,
  step: 1 | -1
): BillRange {
  return periodRange(unit, dayjs(start).add(step, unit).toDate())
}
