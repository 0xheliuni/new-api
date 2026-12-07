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
/** 与后端一致：授信额度、预付金额和收款都要大于 0（至少 1 微美元）且不超过 10 亿美元。 */
export const MAX_CUSTOMER_AMOUNT_USD = 1_000_000_000

export function isValidCustomerAmount(value: number): boolean {
  return (
    Number.isFinite(value) &&
    Math.round(value * 1_000_000) > 0 &&
    value <= MAX_CUSTOMER_AMOUNT_USD
  )
}
