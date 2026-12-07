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

import { resolveBillQuery, toBillQueryParams } from '../lib/search'

const now = new Date(2026, 11, 2, 10, 30)

it('without filters the bill shows today by day at the 6.8 exchange rate', () => {
  const query = resolveBillQuery({}, now)
  expect(query).toMatchObject({
    tab: 'summary',
    unit: 'day',
    rate: 6.8,
    split: false,
  })
  expect(query.start).toEqual(new Date(2026, 11, 2))
  expect(query.end).toEqual(new Date(2026, 11, 2, 23, 59, 59, 999))
})

it('without a range the week unit covers the current Monday-to-Sunday week', () => {
  const query = resolveBillQuery({ unit: 'week' }, now)
  expect(query.start).toEqual(new Date(2026, 10, 30))
  expect(query.end).toEqual(new Date(2026, 11, 6, 23, 59, 59, 999))
})

it('an unusable exchange rate in the URL falls back to the default', () => {
  expect(resolveBillQuery({ rate: 0 }, now).rate).toBe(6.8)
})

it('request parameters use seconds and drop customer and channel for customers themselves', () => {
  const query = resolveBillQuery(
    {
      startTime: new Date(2026, 11, 1).getTime(),
      endTime: new Date(2026, 11, 1, 23, 59, 59, 999).getTime(),
      userId: 7,
      channel: 3,
      model: 'gpt',
    },
    now
  )
  const start = Math.floor(new Date(2026, 11, 1).getTime() / 1000)
  expect(toBillQueryParams(query, true)).toEqual({
    start_timestamp: start,
    end_timestamp: start + 86399,
    exchange_rate: 6.8,
    model_name: 'gpt',
    token_name: undefined,
    user_id: 7,
    channel: 3,
  })
  expect(toBillQueryParams(query, false)).toMatchObject({
    user_id: undefined,
    channel: undefined,
  })
})
