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
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

import { BillDetailTable } from './components/bill-detail-table'
import { BillExportDialog } from './components/bill-export-dialog'
import { BillSummaryTab } from './components/bill-summary-tab'
import { useBillQuery } from './hooks/use-bill-query'

const route = getRouteApi('/_authenticated/bill-management/')

/** 账单管理：汇总账单与明细账单两个标签，共用一套 URL 筛选。 */
export function BillManagement() {
  const { t } = useTranslation()
  const navigate = route.useNavigate()
  const query = useBillQuery()

  // 切换标签保留筛选，页码回到第一页。
  const handleTabChange = (value: string) => {
    navigate({
      search: (prev) => ({
        ...prev,
        tab: value === 'detail' ? 'detail' : undefined,
        page: undefined,
      }),
    })
  }

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>{t('Bill Management')}</SectionPageLayout.Title>
      <SectionPageLayout.Actions>
        <BillExportDialog />
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <Tabs value={query.tab} onValueChange={handleTabChange}>
          <TabsList>
            <TabsTrigger value='summary'>{t('Summary bill')}</TabsTrigger>
            <TabsTrigger value='detail'>{t('Detail bill')}</TabsTrigger>
          </TabsList>
          <TabsContent value='summary' className='mt-3'>
            <BillSummaryTab />
          </TabsContent>
          <TabsContent value='detail' className='mt-3'>
            <BillDetailTable />
          </TabsContent>
        </Tabs>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
