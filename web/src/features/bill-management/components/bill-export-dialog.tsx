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
import { Download } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { useIsAdmin } from '@/hooks/use-admin'
import { handleServerError } from '@/lib/handle-server-error'

import { exportBillSummary } from '../api'
import { useBillQuery } from '../hooks/use-bill-query'
import { toBillQueryParams } from '../lib/search'

type BillMode = 'internal' | 'external'

/** 按当前筛选导出 Excel：选择口径、是否附逐日明细、明细是否分模型；被截断时提示。 */
export function BillExportDialog() {
  const { t } = useTranslation()
  const isAdmin = useIsAdmin()
  const query = useBillQuery()
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<BillMode>('internal')
  const [withDetail, setWithDetail] = useState(false)
  const [splitModel, setSplitModel] = useState(false)
  const [exporting, setExporting] = useState(false)

  const modeItems = [
    { value: 'internal', label: t('Internal (split by channel & model)') },
    { value: 'external', label: t('External customer (merged channels)') },
  ]

  const handleExport = async () => {
    setExporting(true)
    try {
      const { truncated } = await exportBillSummary(
        {
          ...toBillQueryParams(query, isAdmin),
          granularity: query.unit,
          bill_mode: mode,
          with_detail: withDetail ? 1 : 0,
          detail_split_model: withDetail && splitModel ? 1 : 0,
        },
        isAdmin
      )
      if (truncated) {
        toast.warning(t('Export truncated, please narrow the time range'))
      } else {
        toast.success(t('Bill exported'))
      }
      setOpen(false)
    } catch (error) {
      handleServerError(error, t('Bill export failed'))
    } finally {
      setExporting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button type='button' variant='outline' size='sm'>
          <Download aria-hidden='true' className='size-4' />
          {t('Export Summary Bill')}
        </Button>
      }
      title={t('Export Summary Bill')}
      description={t('Exports the bill for the current filters.')}
      bodyClassName='space-y-4'
      footer={
        <>
          <Button variant='outline' onClick={() => setOpen(false)}>
            {t('Cancel')}
          </Button>
          <Button onClick={handleExport} disabled={exporting}>
            {t('Export')}
          </Button>
        </>
      }
    >
      <div className='space-y-2'>
        <Label>{t('Bill mode')}</Label>
        <Select
          items={modeItems}
          value={mode}
          onValueChange={(value) =>
            setMode(value === 'external' ? 'external' : 'internal')
          }
        >
          <SelectTrigger aria-label={t('Bill mode')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {modeItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
      <div className='flex items-center justify-between gap-2'>
        <span className='text-sm'>{t('Include daily detail')}</span>
        <Switch
          aria-label={t('Include daily detail')}
          checked={withDetail}
          onCheckedChange={setWithDetail}
        />
      </div>
      {withDetail && (
        <div className='flex items-center justify-between gap-2'>
          <span className='text-sm'>{t('Split detail by model')}</span>
          <Switch
            aria-label={t('Split detail by model')}
            checked={splitModel}
            onCheckedChange={setSplitModel}
          />
        </div>
      )}
    </Dialog>
  )
}
