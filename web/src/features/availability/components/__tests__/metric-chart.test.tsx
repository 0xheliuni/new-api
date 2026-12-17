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
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { assert, describe, expect, test, vi } from 'vitest'

import type { AvailabilityEntity, AvailabilityMetric } from '../../types'
import { EntityAccordion } from '../entity-accordion'

type Datum = { hour: string; series: string; value: number | null }
interface ChartSpec {
  type: string
  data: { id: string; values: Datum[] }[]
  axes: { orient: string; label: { formatMethod: (value: number) => string } }[]
  tooltip: Record<
    'dimension' | 'mark',
    { content: { value: (datum: Datum) => string }[] }
  >
  point: { visible: boolean }
}

const chart = vi.hoisted(() => vi.fn((_props: { spec: ChartSpec }) => null))
vi.mock('@visactor/react-vchart', () => ({ VChart: chart }))
vi.mock('@visactor/vchart', () => ({
  ThemeManager: { setCurrentTheme: vi.fn() },
}))

const missing: AvailabilityMetric = { best: [null, null, null], lines: [] }
const entity: AvailabilityEntity = {
  id: 'default',
  name: 'Default',
  requests: 50,
  hours: ['23:00', '00:00', '01:00'],
  current: { successRatePct: 99, ttftMs: 125, tps: 8, latencyMs: 1250 },
  metrics: {
    successRate: { best: [98, 99, 100], lines: [] },
    ttft: {
      best: [125, null, 0],
      lines: [
        { id: 'a', name: 'A', points: [125, null, 0] },
        { id: 'b', name: 'B', points: [250, null, 1500] },
      ],
    },
    latency: { best: [1000, 1250, 1500], lines: [] },
    tps: missing,
  },
}

describe('availability trends', () => {
  test('the time series, axis and both tooltip modes use seconds and preserve gaps across midnight', async () => {
    render(<EntityAccordion entities={[entity]} />)
    await waitFor(() => expect(chart).toHaveBeenCalled())
    const spec = chart.mock.calls.find(
      ([props]) => props.spec.data[0].id === 'availability-ttft'
    )?.[0].spec
    assert.isDefined(spec)
    expect(spec).toMatchObject({
      type: 'area',
      stack: false,
      invalidType: 'break',
      legends: { selectMode: 'single' },
      area: { style: { fillOpacity: 0.08, curveType: 'monotone' } },
      line: { style: { lineWidth: 2, curveType: 'monotone' } },
      color: {
        domain: ['Best', 'A', 'B'],
        range: ['#1664FF', '#FF8A00', '#3CC780'],
      },
    })
    const points = spec.data[0].values
    expect(points.filter((d) => d.series === 'Best')).toEqual([
      expect.objectContaining({ hour: '23:00', value: 0.125 }),
      expect.objectContaining({ hour: '00:00', value: null }),
      expect.objectContaining({ hour: '01:00', value: 0 }),
    ])
    const axis = spec.axes.find((axis) => axis.orient === 'left')
    expect(axis?.label.formatMethod(0.25)).toBe('0.25 s')
    for (const mode of ['dimension', 'mark'] as const) {
      const value = spec.tooltip[mode].content[0].value
      expect(points.filter((d) => d.series === 'B').map(value)).toEqual([
        '0.25 s',
        '—',
        '1.5 s',
      ])
      expect(points.filter((d) => d.series === 'A').map(value)).toEqual([
        '0.125 s',
        '—',
        '0 s',
      ])
    }
    expect(spec.point.visible).toBe(true)
    const latency = chart.mock.calls.find(
      ([props]) => props.spec.data[0].id === 'availability-latency'
    )?.[0].spec
    assert.isDefined(latency)
    expect(latency.data[0].values.map((point) => point.value)).toEqual([
      1, 1.25, 1.5,
    ])
    expect(latency.point.visible).toBe(false)
  })

  test('the expanded entity shows responsive cards, an empty metric and a keyboard-accessible summary when collapsed', async () => {
    const user = userEvent.setup()
    const longName = 'example-model-'.repeat(12)
    render(
      <EntityAccordion
        entities={[entity, { ...entity, id: 'extra', name: longName }]}
      />
    )
    const toggle = screen.getByRole('button', { name: /Default/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const trends = screen.getByRole('group', { name: 'Default' })
    expect(trends).toHaveClass('grid-cols-1', 'lg:grid-cols-2')
    expect(within(trends).getAllByRole('heading')).toHaveLength(4)
    expect(within(trends).getByText('No data available')).toBeVisible()
    expect(within(trends).getByText('0.125 s')).toBeVisible()
    expect(within(trends).getByText('1.25 s')).toBeVisible()
    expect(within(trends).getByText('99.00%')).toBeVisible()
    expect(within(trends).getByText('8.0')).toBeVisible()
    expect(screen.getByText(longName)).toHaveClass('truncate')
    toggle.focus()
    await user.keyboard('{Enter}')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(within(toggle).getByText('0.125 s')).toBeVisible()
    expect(within(toggle).getByText('1.25 s')).toBeVisible()
  })

  test('changing language updates fractional seconds and the unit in the same card', async () => {
    const i18n = createInstance()
    await i18n.init({
      lng: 'zhCN',
      resources: {
        zhCN: { translation: { s: '秒' } },
        fr: { translation: { s: 's' } },
      },
    })
    render(
      <I18nextProvider i18n={i18n}>
        <EntityAccordion entities={[entity]} />
      </I18nextProvider>
    )
    const trends = screen.getByRole('group', { name: 'Default' })
    expect(within(trends).getByText('1.25 秒')).toBeVisible()
    await act(async () => {
      await i18n.changeLanguage('fr')
    })
    expect(within(trends).getByText('1,25 s')).toBeVisible()
  })
})
