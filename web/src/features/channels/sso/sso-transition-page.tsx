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
import { Link } from '@tanstack/react-router'
import { Check, Loader2, X } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import {
  useChannelSSOFlow,
  type ChannelSSOStep,
  type ChannelSSOStepKey,
} from './use-channel-sso-flow'

const STEP_ORDER: ChannelSSOStepKey[] = ['verify', 'login', 'open']

type Outcome = 'running' | 'success' | 'error'

// This page is a standalone white screen, deliberately independent of the
// console theme, so the colors below are fixed instead of theme tokens.

function StepIcon(props: { status: ChannelSSOStep['status'] }) {
  if (props.status === 'running') {
    return (
      <span className='flex size-7 items-center justify-center rounded-full bg-neutral-900 text-white shadow-sm ring-4 ring-neutral-900/5'>
        <Loader2 className='size-3.5 animate-spin' aria-hidden='true' />
      </span>
    )
  }
  if (props.status === 'success') {
    return (
      <span className='flex size-7 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm ring-4 ring-emerald-600/10'>
        <Check className='size-3.5' strokeWidth={3} aria-hidden='true' />
      </span>
    )
  }
  if (props.status === 'error') {
    return (
      <span className='flex size-7 items-center justify-center rounded-full bg-red-600 text-white shadow-sm ring-4 ring-red-600/10'>
        <X className='size-3.5' strokeWidth={3} aria-hidden='true' />
      </span>
    )
  }
  return (
    <span
      className='flex size-7 items-center justify-center rounded-full border border-neutral-200 bg-white'
      aria-hidden='true'
    >
      <span className='size-1.5 rounded-full bg-neutral-300' />
    </span>
  )
}

function StepRow(props: {
  step: ChannelSSOStep
  label: string
  description: string
  statusLabel: string
  isLast: boolean
}) {
  const { status } = props.step
  return (
    <li className='relative flex gap-3 pb-6 last:pb-0'>
      {!props.isLast && (
        <span
          aria-hidden='true'
          className='absolute top-8 left-[13px] h-[calc(100%-1.5rem)] w-px bg-neutral-200'
        />
      )}
      <span
        role='img'
        aria-label={props.statusLabel}
        className='relative z-10 flex size-7 shrink-0 items-center justify-center'
      >
        <StepIcon status={status} />
      </span>
      <div
        className={cn(
          'min-w-0 flex-1 rounded-lg px-2 py-0.5 transition-colors',
          status === 'running' && '-ml-2 bg-neutral-50'
        )}
      >
        <p
          className={cn(
            'text-sm leading-6 font-medium',
            status === 'pending' ? 'text-neutral-400' : 'text-neutral-900'
          )}
        >
          {props.label}
        </p>
        <p
          className={cn(
            'text-xs break-words',
            status === 'error' ? 'text-red-600' : 'text-neutral-500'
          )}
        >
          {props.step.detail ?? props.description}
        </p>
      </div>
    </li>
  )
}

function ResultMark(props: { outcome: Outcome }) {
  if (props.outcome === 'success') {
    return (
      <span className='animate-in fade-in zoom-in-50 flex size-20 items-center justify-center rounded-full bg-emerald-600 shadow-[0_16px_40px_-12px_rgba(5,150,105,0.6)] duration-300'>
        <Check
          className='size-10 text-white'
          strokeWidth={3}
          aria-hidden='true'
        />
      </span>
    )
  }
  if (props.outcome === 'error') {
    return (
      <span className='animate-in fade-in zoom-in-50 flex size-20 items-center justify-center rounded-full bg-red-600 shadow-[0_16px_40px_-12px_rgba(220,38,38,0.55)] duration-300'>
        <X className='size-10 text-white' strokeWidth={3} aria-hidden='true' />
      </span>
    )
  }
  return (
    <span className='relative flex size-20 items-center justify-center'>
      <span className='absolute inset-0 rounded-full bg-neutral-900/5 motion-safe:animate-ping' />
      <span className='relative flex size-20 items-center justify-center rounded-full bg-neutral-100'>
        <Loader2
          className='size-8 animate-spin text-neutral-400'
          aria-hidden='true'
        />
      </span>
    </span>
  )
}

function hostOf(url: string | null): string | null {
  if (!url) return null
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

function initialOf(value: string): string {
  const trimmed = value.trim()
  return trimmed ? trimmed.charAt(0).toUpperCase() : '·'
}

type SSOTransitionPageProps = {
  channelId: number
}

export function SSOTransitionPage(props: SSOTransitionPageProps) {
  const { t } = useTranslation()
  const { steps, retry, header, isNotConfigured } = useChannelSSOFlow(
    props.channelId
  )
  const actionsRef = useRef<HTMLDivElement>(null)
  const resultLabelId = useId()

  const stepMeta: Record<
    ChannelSSOStepKey,
    { label: string; description: string }
  > = {
    verify: {
      label: t('Verify'),
      description: t(
        'Confirm the upstream site is reachable and read the upstream account role.'
      ),
    },
    login: {
      label: t('Sign in'),
      description: t('Confirm the upstream session is valid.'),
    },
    open: {
      label: t('Open'),
      description: t('Enter the upstream console.'),
    },
  }

  const statusLabels: Record<ChannelSSOStep['status'], string> = {
    pending: t('Pending'),
    running: t('In progress'),
    success: t('Success'),
    error: t('Error'),
  }

  const stepsByKey = new Map(steps.map((step) => [step.key, step]))
  const failedStep = steps.find((step) => step.status === 'error')
  let outcome: Outcome = 'running'
  if (failedStep) outcome = 'error'
  else if (steps.every((step) => step.status === 'success')) outcome = 'success'
  const resultLabels: Record<Outcome, string> = {
    running: t('Signing in to the upstream site…'),
    success: t('Signed in to the upstream site'),
    error: t('Sign-in failed'),
  }

  const siteTitle =
    header.siteName ?? hostOf(header.baseUrl) ?? t('Connecting…')

  useEffect(() => {
    if (failedStep) actionsRef.current?.focus()
    // Only re-run when which step failed changes, not on every render while
    // it stays failed; otherwise focus would be yanked back repeatedly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failedStep?.key])

  return (
    <main className='relative flex min-h-svh w-full items-center justify-center overflow-hidden bg-neutral-50 px-4 py-10 text-neutral-900'>
      <div
        aria-hidden='true'
        className='pointer-events-none absolute inset-0 overflow-hidden'
      >
        <div className='absolute -top-40 left-1/2 h-[28rem] w-[56rem] -translate-x-1/2 rounded-full bg-gradient-to-br from-emerald-200/60 via-sky-200/50 to-indigo-200/50 blur-3xl' />
        <div className='absolute -right-24 -bottom-24 size-80 rounded-full bg-indigo-200/40 blur-3xl' />
      </div>

      <section
        aria-busy={outcome === 'running'}
        className='relative w-full max-w-md rounded-3xl border border-neutral-200/80 bg-white/90 px-8 py-9 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_24px_60px_-20px_rgba(15,23,42,0.25)] backdrop-blur'
      >
        <header className='flex flex-col items-center text-center'>
          <span
            aria-hidden='true'
            className='mb-4 flex size-12 items-center justify-center rounded-2xl bg-neutral-900 text-lg font-semibold tracking-tight text-white shadow-sm'
          >
            {initialOf(siteTitle)}
          </span>
          <p className='text-[11px] font-medium tracking-[0.18em] text-neutral-400 uppercase'>
            {t('Single Sign-On')}
          </p>
          <h1 className='mt-1 w-full truncate text-xl font-semibold tracking-tight'>
            {siteTitle}
          </h1>
          {header.baseUrl && (
            <p className='mt-1 w-full truncate text-xs text-neutral-400'>
              {header.baseUrl}
            </p>
          )}
        </header>

        <ol aria-live='polite' className='mt-8 flex flex-col'>
          {STEP_ORDER.map((key, index) => {
            const step = stepsByKey.get(key)
            if (!step) return null
            return (
              <StepRow
                key={key}
                step={step}
                label={stepMeta[key].label}
                description={stepMeta[key].description}
                statusLabel={statusLabels[step.status]}
                isLast={index === STEP_ORDER.length - 1}
              />
            )
          })}
        </ol>

        <div className='mt-8 flex flex-col items-center gap-3 border-t border-neutral-100 pt-8'>
          <span role='img' aria-labelledby={resultLabelId}>
            <ResultMark outcome={outcome} />
          </span>
          <p
            id={resultLabelId}
            className={cn(
              'text-sm font-medium',
              outcome === 'success' && 'text-emerald-700',
              outcome === 'error' && 'text-red-600',
              outcome === 'running' && 'text-neutral-500'
            )}
          >
            {resultLabels[outcome]}
          </p>
        </div>

        {failedStep && (
          <div
            ref={actionsRef}
            tabIndex={-1}
            className='mt-6 flex flex-wrap justify-center gap-2 outline-none'
          >
            <Button type='button' size='sm' onClick={retry}>
              {t('Retry')}
            </Button>
            <Button
              type='button'
              size='sm'
              variant='outline'
              render={<Link to='/channels' />}
            >
              {isNotConfigured ? t('Edit channel') : t('Back to channels')}
            </Button>
          </div>
        )}

        <p className='mt-8 text-center text-[11px] leading-5 text-neutral-400'>
          {t('Keep this page open until the upstream console opens.')}
        </p>
      </section>
    </main>
  )
}
