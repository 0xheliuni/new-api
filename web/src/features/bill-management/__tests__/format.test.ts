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
import { expect, it } from 'vitest'

import {
  formatDiscount,
  ratioSourceLabelKey,
  settlementLabelKey,
} from '../lib/format'

it.each([
  [0.8, 'en', '×0.80'],
  [0.756, 'fr', '×0,76'],
  [null, 'en', '-'],
])('a discount of %s in %s reads %s', (ratio, locale, expected) => {
  expect(formatDiscount(ratio, locale)).toBe(expected)
})

it.each([
  ['group', 'Group ratio'],
  ['dedicated', 'Dedicated ratio'],
  ['mixed', 'Multiple ratios'],
  ['', null],
])('ratio source %s is labelled %s', (source, key) => {
  expect(ratioSourceLabelKey(source)).toBe(key)
})

it.each([
  ['credit', 'Credit'],
  ['prepaid', 'Prepaid'],
  [undefined, 'Not set'],
])('settlement type %s is labelled %s', (type, key) => {
  expect(settlementLabelKey(type)).toBe(key)
})
