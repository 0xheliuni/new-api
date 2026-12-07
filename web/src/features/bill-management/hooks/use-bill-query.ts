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
import { getRouteApi } from '@tanstack/react-router'
import { useMemo, useState } from 'react'

import { resolveBillQuery, type BillQuery } from '../lib/search'

const route = getRouteApi('/_authenticated/bill-management/')

/** 当前 URL 上的账单查询；没写时间范围时取打开页面那一刻所在的这一段。 */
export function useBillQuery(): BillQuery {
  const search = route.useSearch()
  const [now] = useState(() => new Date())
  return useMemo(() => resolveBillQuery(search, now), [search, now])
}
