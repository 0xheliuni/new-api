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
import { expect, test } from 'vitest'

import { toIntlLocale } from '@/i18n/languages'

import { createMetricFormatters, metricDisplayValue } from '../lib'

test.each([
  ['zhCN', '秒', '0.001 秒'],
  ['zhTW', '秒', '0.001 秒'],
  ['en', 's', '0.001 s'],
  ['ja', 's', '0.001 s'],
  ['fr', 's', '0,001 s'],
  ['ru', 's', '0,001 s'],
  ['vi', 's', '0,001 s'],
])(
  '%s preserves a one-millisecond reading in seconds',
  (language, unit, expected) => {
    const format = createMetricFormatters(toIntlLocale(language), unit)
    expect(format.ttft(metricDisplayValue('ttft', 1))).toBe(expected)
    expect(format.latency(metricDisplayValue('latency', 1))).toBe(expected)
  }
)

test('an invalid locale falls back to the runtime locale and missing readings remain distinct from zero', () => {
  const format = createMetricFormatters(toIntlLocale('invalid_locale'), 's')
  expect(format.latency(metricDisplayValue('latency', 1500))).toBe(
    `${(1.5).toLocaleString()} s`
  )
  expect(format.ttft(metricDisplayValue('ttft', null))).toBe('—')
  expect(format.latency(metricDisplayValue('latency', Number.NaN))).toBe('—')
  expect(format.latency(metricDisplayValue('latency', 0))).toBe('0 s')
})
