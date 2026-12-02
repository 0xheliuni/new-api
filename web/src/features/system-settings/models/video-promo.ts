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
import { requireServerSuccess } from '@/lib/server-error-message'

import { getSystemOptions, updateSystemOption } from '../api'
import type { VideoPromoConfig } from '../types'
import { safeJsonParse } from '../utils/json-parser'

// Video limited-time discounts are stored per model in one option, separate
// from the model pricing options (setting/billing_setting/video_promo.go).
export const VIDEO_PROMO_OPTION_KEY = 'billing_setting.video_promo'

export type VideoPromoMap = Record<string, VideoPromoConfig>

export function parseVideoPromoMap(value?: string | null): VideoPromoMap {
  const parsed = safeJsonParse<unknown>(value, { fallback: {}, silent: true })
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as VideoPromoMap)
    : {}
}

/**
 * Discount signature with the tiers sorted, so a discount parsed from the
 * backend and one rebuilt by the editor compare equal when they mean the same
 * thing. An empty discount signs as '' like a missing one.
 */
export function videoPromoSignature(promo?: VideoPromoConfig | null) {
  if (!promo) return ''
  const factors = Object.keys(promo.factors || {})
    .sort()
    .map((tier) => [tier, promo.factors[tier]] as const)
  if (factors.length === 0 && !promo.start_at && !promo.end_at) return ''
  return JSON.stringify({
    factors,
    start_at: promo.start_at || 0,
    end_at: promo.end_at || 0,
  })
}

/** Returns a copy of promos with the model's discount set, or removed when empty. */
export function withModelVideoPromo(
  promos: VideoPromoMap,
  modelName: string,
  promo?: VideoPromoConfig | null
): VideoPromoMap {
  const next = { ...promos }
  if (promo && videoPromoSignature(promo)) next[modelName] = promo
  else delete next[modelName]
  return next
}

type VideoPromoChanges = Record<string, VideoPromoConfig | null | undefined>

/** The models whose discount differs between before and after, with their new discount. */
export function changedVideoPromos(
  before: VideoPromoChanges,
  after: VideoPromoChanges
): VideoPromoChanges {
  const names = new Set([...Object.keys(before), ...Object.keys(after)])
  return Object.fromEntries(
    [...names]
      .filter(
        (name) =>
          videoPromoSignature(before[name]) !== videoPromoSignature(after[name])
      )
      .map((name) => [name, after[name]])
  )
}

/**
 * The checks billing_setting.ValidateVideoPromo and the option controller run
 * on save, plus the tier check when the model's tiers are known. Returns the
 * i18n key of the first problem, or null.
 */
export function videoPromoError(
  promo: VideoPromoConfig | null | undefined,
  tiers: string[] = []
): string | null {
  const factorTiers = Object.keys(promo?.factors ?? {})
  if (!promo || factorTiers.length === 0) return null
  if (!promo.start_at || !promo.end_at) {
    return 'Set both the start and end time of the discount'
  }
  if (promo.start_at >= promo.end_at) {
    return 'The discount must start before it ends'
  }
  if (
    factorTiers.some(
      (tier) => !(promo.factors[tier] > 0 && promo.factors[tier] <= 1)
    )
  ) {
    return 'Discount factors must be greater than 0 and at most 1'
  }
  if (tiers.length > 0 && factorTiers.some((tier) => !tiers.includes(tier))) {
    return 'Discounts can only use the pricing tiers of this model'
  }
  return null
}

export async function getStoredVideoPromos(): Promise<VideoPromoMap> {
  const options = requireServerSuccess(await getSystemOptions()).data
  return parseVideoPromoMap(
    options.find((option) => option.key === VIDEO_PROMO_OPTION_KEY)?.value
  )
}

/**
 * Writes the given models' discounts into the latest stored discounts, so
 * models another administrator changed meanwhile keep their discounts.
 */
export async function saveVideoPromos(promos: VideoPromoChanges) {
  let stored = await getStoredVideoPromos()
  for (const [modelName, promo] of Object.entries(promos)) {
    stored = withModelVideoPromo(stored, modelName, promo)
  }
  requireServerSuccess(
    await updateSystemOption({
      key: VIDEO_PROMO_OPTION_KEY,
      value: JSON.stringify(stored),
    })
  )
}
