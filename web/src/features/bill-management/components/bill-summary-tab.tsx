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
import { useIsAdmin } from '@/hooks/use-admin'

import { useBillQuery } from '../hooks/use-bill-query'
import { BillCustomersTable } from './bill-customers-table'
import { BillStatementView } from './bill-statement-view'

/** 汇总账单：管理员没选客户时看客户汇总，选了客户或客户本人看汇总账单。 */
export function BillSummaryTab() {
  const isAdmin = useIsAdmin()
  const query = useBillQuery()
  if (isAdmin && query.userId === undefined) {
    return <BillCustomersTable />
  }
  return <BillStatementView />
}
