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
/* eslint-disable react-refresh/only-export-components */
import type { KeyboardEvent } from 'react'

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'

/** 成本核算与账单默认的美元兑人民币汇率。 */
export const DEFAULT_EXCHANGE_RATE = 6.8

/** 空输入、非数字或不大于 0 时回落到默认汇率。 */
export function normalizeExchangeRate(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value > 0
    ? value
    : DEFAULT_EXCHANGE_RATE
}

interface ExchangeRateInputProps {
  /** NaN 表示输入框为空。 */
  value: number
  onChange: (value: number) => void
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void
  'aria-label': string
}

/** `$1 = [ ] CNY` 汇率输入，成本核算和账单共用。 */
export function ExchangeRateInput(props: ExchangeRateInputProps) {
  return (
    <InputGroup className='h-8 w-full min-w-0'>
      <InputGroupAddon>$1 =</InputGroupAddon>
      <InputGroupInput
        aria-label={props['aria-label']}
        type='number'
        step={0.1}
        value={Number.isFinite(props.value) ? props.value : ''}
        onChange={(e) =>
          props.onChange(
            e.target.value === '' ? Number.NaN : Number(e.target.value)
          )
        }
        onKeyDown={props.onKeyDown}
      />
      <InputGroupAddon align='inline-end'>CNY</InputGroupAddon>
    </InputGroup>
  )
}
