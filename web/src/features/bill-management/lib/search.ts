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
import { z } from 'zod'

import { normalizeExchangeRate } from '@/components/exchange-rate-input'

import { periodRange, type BillUnit } from './period'

/** 账单接口的查询参数（秒）；user_id、channel 只有管理员接口认。 */
export interface BillQueryParams {
  start_timestamp: number
  end_timestamp: number
  exchange_rate: number
  model_name?: string
  token_name?: string
  user_id?: number
  channel?: number
}

/** 账单页的 URL 参数；时间用毫秒，与使用日志一致，发请求前换成秒。 */
export const billSearchSchema = z.object({
  tab: z.enum(['summary', 'detail']).optional().catch(undefined),
  unit: z.enum(['day', 'week', 'month']).optional().catch(undefined),
  startTime: z.number().optional().catch(undefined),
  endTime: z.number().optional().catch(undefined),
  userId: z.number().optional().catch(undefined),
  model: z.string().optional().catch(undefined),
  token: z.string().optional().catch(undefined),
  channel: z.number().optional().catch(undefined),
  rate: z.number().optional().catch(undefined),
  split: z.boolean().optional().catch(undefined),
  page: z.number().optional().catch(undefined),
  pageSize: z.number().optional().catch(undefined),
})

export type BillSearch = z.infer<typeof billSearchSchema>

export interface BillQuery {
  tab: 'summary' | 'detail'
  unit: BillUnit
  start: Date
  end: Date
  userId?: number
  model?: string
  token?: string
  channel?: number
  rate: number
  split: boolean
}

/** URL 参数补上默认值：汇总账单、按天、当前单位所在的这一段、汇率 6.8。 */
export function resolveBillQuery(search: BillSearch, now: Date): BillQuery {
  const unit = search.unit ?? 'day'
  const fallback = periodRange(unit, now)
  return {
    tab: search.tab ?? 'summary',
    unit,
    start: search.startTime ? new Date(search.startTime) : fallback.start,
    end: search.endTime ? new Date(search.endTime) : fallback.end,
    userId: search.userId,
    model: search.model,
    token: search.token,
    channel: search.channel,
    rate: normalizeExchangeRate(search.rate),
    split: search.split ?? false,
  }
}

/** 接口参数（秒）；客户本人的接口不认 user_id 和 channel，不发。 */
export function toBillQueryParams(
  query: BillQuery,
  isAdmin: boolean
): BillQueryParams {
  return {
    start_timestamp: Math.floor(query.start.getTime() / 1000),
    end_timestamp: Math.floor(query.end.getTime() / 1000),
    exchange_rate: query.rate,
    model_name: query.model,
    token_name: query.token,
    user_id: isAdmin ? query.userId : undefined,
    channel: isAdmin ? query.channel : undefined,
  }
}
