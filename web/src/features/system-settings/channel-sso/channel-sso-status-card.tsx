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
import { CircleAlert, CircleCheck, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import type { ChannelSSOStatus } from '@/features/channels/sso/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

type ChannelSSOStatusCardProps = {
  status: ChannelSSOStatus | undefined
  isLoading: boolean
  isError: boolean
  onRetry: () => void
}

export function ChannelSSOStatusCard(props: ChannelSSOStatusCardProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)

  if (props.isLoading) {
    return (
      <div className='text-muted-foreground flex items-center gap-2 text-sm'>
        <Loader2 className='size-4 animate-spin' aria-hidden='true' />
        {t('Checking Channel SSO status…')}
      </div>
    )
  }

  if (props.isError || !props.status) {
    return (
      <Alert variant='destructive'>
        <CircleAlert aria-hidden='true' />
        <AlertTitle>{t('Failed to load Channel SSO status')}</AlertTitle>
        <AlertDescription>
          <Button
            type='button'
            size='sm'
            variant='outline'
            onClick={props.onRetry}
          >
            {t('Retry')}
          </Button>
        </AlertDescription>
      </Alert>
    )
  }

  const status = props.status
  const secretSourceLabels: Record<string, string> = {
    settings: t('Saved in System Settings'),
    environment: t('Provided by server environment variables'),
    '': t('Not configured'),
  }

  if (!status.enabled) {
    return (
      <Alert className='border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-50'>
        <CircleAlert aria-hidden='true' />
        <AlertTitle>{t('Channel SSO is not enabled')}</AlertTitle>
        <AlertDescription>
          <p>
            {t(status.reason || 'Channel SSO is not enabled on this server')}
          </p>
          <p>
            {t(
              'Finish the configuration below. Values saved here take effect immediately; no restart is needed.'
            )}
          </p>
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <Alert className='border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-50'>
      <CircleCheck aria-hidden='true' />
      <AlertTitle>{t('Channel SSO is enabled')}</AlertTitle>
      <AlertDescription>
        <dl className='grid gap-1 text-xs sm:grid-cols-[auto_1fr] sm:gap-x-4'>
          <dt className='opacity-70'>{t('Proxy Domain')}</dt>
          <dd className='font-mono break-all'>{status.proxy_domain || '-'}</dd>
          <dt className='opacity-70'>{t('Proxy Scheme')}</dt>
          <dd className='font-mono'>{status.scheme || '-'}</dd>
          <dt className='opacity-70'>{t('Session Lifetime')}</dt>
          <dd>
            {t('{{seconds}} seconds', {
              seconds: formatNumber(status.session_ttl, locale),
            })}
          </dd>
          <dt className='opacity-70'>{t('Secret source')}</dt>
          <dd>{secretSourceLabels[status.secret_source ?? '']}</dd>
        </dl>
      </AlertDescription>
    </Alert>
  )
}
