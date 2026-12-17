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
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { toIntlLocale } from '@/i18n/languages'

import { createMetricFormatters, METRIC_KEYS, metricDisplayValue } from '../lib'
import type { AvailabilityEntity, AvailabilityMetricKey } from '../types'
import { EntityRow } from './entity-row'
import { MetricChart } from './metric-chart'

interface EntityAccordionProps {
  entities: AvailabilityEntity[]
}

export function EntityAccordion(props: EntityAccordionProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const secondsUnit = t('s')
  const formats = useMemo(
    () => createMetricFormatters(locale, secondsUnit),
    [locale, secondsUnit]
  )

  const metricTitles: Record<AvailabilityMetricKey, string> = {
    successRate: t('Success Rate'),
    ttft: t('Time To First Token'),
    tps: t('Tokens / sec'),
    latency: t('Average Latency'),
  }

  return (
    <Accordion
      multiple
      defaultValue={props.entities.length > 0 ? [props.entities[0].id] : []}
      className='gap-3'
    >
      {props.entities.map((entity) => {
        const current = entity.current
        const summary = {
          successRate: formats.successRate(
            metricDisplayValue('successRate', current.successRatePct)
          ),
          ttft: formats.ttft(metricDisplayValue('ttft', current.ttftMs)),
          tps: formats.tps(metricDisplayValue('tps', current.tps)),
          latency: formats.latency(
            metricDisplayValue('latency', current.latencyMs)
          ),
        }
        return (
          <AccordionItem
            key={entity.id}
            value={entity.id}
            data-testid={`status-entity-${entity.id}`}
            className='bg-card min-w-0 rounded-xl border'
          >
            <AccordionTrigger className='hover:bg-muted/40 min-w-0 items-center gap-3 px-3 py-3 hover:no-underline sm:px-4'>
              <EntityRow entity={entity} summary={summary} />
            </AccordionTrigger>
            <AccordionContent className='px-2 pb-2 sm:px-4 sm:pb-4'>
              <div
                role='group'
                aria-label={entity.name}
                className='grid grid-cols-1 gap-3 lg:grid-cols-2'
              >
                {METRIC_KEYS.map((key) => (
                  <MetricChart
                    key={key}
                    metricKey={key}
                    metric={entity.metrics[key]}
                    hours={entity.hours}
                    title={metricTitles[key]}
                    summary={summary[key]}
                    format={formats[key]}
                  />
                ))}
              </div>
            </AccordionContent>
          </AccordionItem>
        )
      })}
    </Accordion>
  )
}
