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
import { describe, expect, it } from 'vitest'

import { periodRange, shiftPeriod } from '../lib/period'

describe('periodRange', () => {
  it('a week anchored on a Sunday runs from the previous Monday to that Sunday', () => {
    expect(periodRange('week', new Date(2026, 11, 6, 15))).toEqual({
      start: new Date(2026, 10, 30),
      end: new Date(2026, 11, 6, 23, 59, 59, 999),
    })
  })

  it('a month runs from its first to its last day', () => {
    expect(periodRange('month', new Date(2027, 1, 10))).toEqual({
      start: new Date(2027, 1, 1),
      end: new Date(2027, 1, 28, 23, 59, 59, 999),
    })
  })

  it('a day runs from midnight to its last millisecond', () => {
    expect(periodRange('day', new Date(2026, 11, 2, 10, 30))).toEqual({
      start: new Date(2026, 11, 2),
      end: new Date(2026, 11, 2, 23, 59, 59, 999),
    })
  })
})

describe('shiftPeriod', () => {
  it('the next week after the last week of December starts in the new year', () => {
    expect(shiftPeriod('week', new Date(2026, 11, 28), 1)).toEqual({
      start: new Date(2027, 0, 4),
      end: new Date(2027, 0, 10, 23, 59, 59, 999),
    })
  })

  it('the month before January is December of the previous year', () => {
    expect(shiftPeriod('month', new Date(2027, 0, 1), -1)).toEqual({
      start: new Date(2026, 11, 1),
      end: new Date(2026, 11, 31, 23, 59, 59, 999),
    })
  })

  it('moving a custom range by a day snaps to the whole next day', () => {
    expect(shiftPeriod('day', new Date(2026, 11, 2, 10, 30), 1)).toEqual({
      start: new Date(2026, 11, 3),
      end: new Date(2026, 11, 3, 23, 59, 59, 999),
    })
  })
})
