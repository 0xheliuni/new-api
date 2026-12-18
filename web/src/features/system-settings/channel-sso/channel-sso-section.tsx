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
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import * as z from 'zod'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { PasswordInput } from '@/components/password-input'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { getChannelSSOStatus } from '@/features/channels/sso/api'
import { createServerError } from '@/lib/server-error-message'

import { FormDirtyIndicator } from '../components/form-dirty-indicator'
import { FormNavigationGuard } from '../components/form-navigation-guard'
import {
  SettingsForm,
  SettingsFormGrid,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useResetForm } from '../hooks/use-reset-form'
import { useUpdateOption } from '../hooks/use-update-option'
import { ChannelSSOStatusCard } from './channel-sso-status-card'

/** Flat option keys this page reads and writes. */
export type ChannelSSOSettingsValues = {
  'channel_sso.proxy_domain': string
  'channel_sso.scheme': string
  'channel_sso.session_ttl': string
  'channel_sso.secret': string
  'channel_sso.allow_http_upstream': string
}

type ChannelSSOFormValues = {
  proxy_domain: string
  scheme: string
  session_ttl: string
  secret: string
  allow_http_upstream: boolean
}

const proxyDomainPattern =
  /^(?:\[[0-9a-fA-F:.]+\]|[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*)(?::(\d{1,5}))?$/

function isValidProxyDomain(value: string): boolean {
  if (value.trim() === '') return true
  if (value !== value.trim()) return false
  const match = value.match(proxyDomainPattern)
  if (!match) return false
  const port = match[1]
  if (port) {
    const number = Number(port)
    if (!Number.isInteger(number) || number < 1 || number > 65535) return false
  }
  return true
}

const createSchema = (t: (key: string) => string) =>
  z.object({
    proxy_domain: z
      .string()
      .refine(
        isValidProxyDomain,
        t('Enter a host or host:port without a scheme, path, or wildcard')
      ),
    scheme: z
      .string()
      .refine(
        (value) => value === 'https' || value === 'http',
        t('The SSO proxy scheme must be https or http')
      ),
    session_ttl: z.string().refine((value) => {
      const trimmed = value.trim()
      if (!trimmed) return true
      const seconds = Number(trimmed)
      return (
        Number.isInteger(seconds) && seconds >= 60 && seconds <= 7 * 24 * 3600
      )
    }, t('Session lifetime must be a whole number between 60 and 604800 seconds')),
    secret: z
      .string()
      .refine(
        (value) =>
          value === '' ||
          (value === value.trim() && value.length >= 32 && value.length <= 512),
        t(
          'The secret must be 32 to 512 characters without surrounding whitespace'
        )
      ),
    allow_http_upstream: z.boolean(),
  })

type OptionUpdate = { key: string; value: string }

function generateSecret(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}

type ChannelSSOSectionProps = {
  defaultValues: ChannelSSOSettingsValues
}

export function ChannelSSOSection(props: ChannelSSOSectionProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const updateOption = useUpdateOption()
  const schema = createSchema(t)
  const formDefaults: ChannelSSOFormValues = {
    proxy_domain: props.defaultValues['channel_sso.proxy_domain'],
    scheme: props.defaultValues['channel_sso.scheme'],
    session_ttl: props.defaultValues['channel_sso.session_ttl'],
    secret: '',
    allow_http_upstream:
      props.defaultValues['channel_sso.allow_http_upstream'] === 'true',
  }
  const form = useForm<ChannelSSOFormValues>({
    resolver: zodResolver(schema),
    defaultValues: formDefaults,
  })
  useResetForm(form, formDefaults)

  const statusQuery = useQuery({
    queryKey: ['channel-sso-status'],
    queryFn: async () => {
      const res = await getChannelSSOStatus()
      if (!res.success || !res.data) {
        throw createServerError(res, t('Failed to load Channel SSO status'))
      }
      return res.data
    },
    retry: false,
  })

  const [confirmSecretOpen, setConfirmSecretOpen] = useState(false)
  const pendingUpdatesRef = useRef<OptionUpdate[]>([])

  const commit = async (
    updates: OptionUpdate[],
    values: ChannelSSOFormValues
  ) => {
    try {
      for (const update of updates) {
        await updateOption.mutateAsync(update)
      }
    } catch {
      return
    }
    form.reset({ ...values, secret: '' })
    void queryClient.invalidateQueries({ queryKey: ['channel-sso-status'] })
  }

  const onSubmit = async (values: ChannelSSOFormValues) => {
    const defaults = props.defaultValues
    const domain = values.proxy_domain.trim()
    const ttl = values.session_ttl.trim()
    const updates: OptionUpdate[] = []

    if (domain !== defaults['channel_sso.proxy_domain'].trim()) {
      updates.push({ key: 'channel_sso.proxy_domain', value: domain })
    }
    if (values.scheme !== defaults['channel_sso.scheme']) {
      updates.push({ key: 'channel_sso.scheme', value: values.scheme })
    }
    if (ttl !== defaults['channel_sso.session_ttl'].trim()) {
      updates.push({ key: 'channel_sso.session_ttl', value: ttl })
    }
    if (
      String(values.allow_http_upstream) !==
      defaults['channel_sso.allow_http_upstream']
    ) {
      updates.push({
        key: 'channel_sso.allow_http_upstream',
        value: String(values.allow_http_upstream),
      })
    }

    if (values.secret) {
      pendingUpdatesRef.current = updates
      setConfirmSecretOpen(true)
      return
    }
    if (updates.length === 0) {
      toast.info(t('No changes to save'))
      return
    }
    await commit(updates, values)
  }

  const handleConfirmSecret = async () => {
    const values = form.getValues()
    const updates = [...pendingUpdatesRef.current]
    if (values.secret) {
      updates.push({ key: 'channel_sso.secret', value: values.secret })
    }
    pendingUpdatesRef.current = []
    setConfirmSecretOpen(false)
    await commit(updates, values)
  }

  const handleReset = () => {
    form.reset({ ...formDefaults, secret: '' })
    toast.success(t('Form reset to saved values'))
  }

  return (
    <>
      <FormNavigationGuard when={form.formState.isDirty} />

      <SettingsSection title={t('Channel SSO')}>
        <ChannelSSOStatusCard
          status={statusQuery.data}
          isLoading={statusQuery.isLoading}
          isError={statusQuery.isError}
          onRetry={() => {
            void statusQuery.refetch()
          }}
        />

        <Form {...form}>
          <SettingsForm
            onSubmit={form.handleSubmit(onSubmit)}
            autoComplete='off'
          >
            <SettingsPageFormActions
              onSave={form.handleSubmit(onSubmit)}
              onReset={handleReset}
              isSaving={updateOption.isPending}
              isResetDisabled={!form.formState.isDirty}
              saveLabel='Save Channel SSO settings'
            />
            <FormDirtyIndicator isDirty={form.formState.isDirty} />

            <SettingsFormGrid>
              <FormField
                control={form.control}
                name='proxy_domain'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Proxy Domain')}</FormLabel>
                    <FormControl>
                      <Input
                        placeholder='sso.example.com'
                        autoComplete='off'
                        {...field}
                        onChange={(event) => field.onChange(event.target.value)}
                      />
                    </FormControl>
                    <FormDescription>
                      {t(
                        'Parent domain for the short-lived SSO subdomains, for example sso.example.com. A wildcard DNS record and a wildcard TLS certificate must cover the subdomains.'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='scheme'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Proxy Scheme')}</FormLabel>
                    <Select
                      items={[
                        { value: 'https', label: t('https (recommended)') },
                        {
                          value: 'http',
                          label: t('http (local development only)'),
                        },
                      ]}
                      onValueChange={field.onChange}
                      value={field.value}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent alignItemWithTrigger={false}>
                        <SelectGroup>
                          <SelectItem value='https'>
                            {t('https (recommended)')}
                          </SelectItem>
                          <SelectItem value='http'>
                            {t('http (local development only)')}
                          </SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <FormDescription>
                      {t(
                        'Use http only while debugging locally. Production deployments must use https with secure session cookies.'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='allow_http_upstream'
                render={({ field }) => (
                  <SettingsSwitchItem>
                    <SettingsSwitchContent>
                      <FormLabel>{t('Allow HTTP upstream')}</FormLabel>
                      <FormDescription>
                        {t(
                          'Accept a plain http upstream console URL while the proxy scheme is https. The upstream username, password, and session are sent unencrypted, so enable it only for a trusted upstream.'
                        )}
                      </FormDescription>
                    </SettingsSwitchContent>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </FormControl>
                  </SettingsSwitchItem>
                )}
              />

              <FormField
                control={form.control}
                name='session_ttl'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Session Lifetime (seconds)')}</FormLabel>
                    <FormControl>
                      <Input
                        inputMode='numeric'
                        placeholder='7200'
                        autoComplete='off'
                        {...field}
                        onChange={(event) => field.onChange(event.target.value)}
                      />
                    </FormControl>
                    <FormDescription>
                      {t(
                        'How long an opened SSO session stays valid. Leave blank to use the default of 7200 seconds (2 hours).'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='secret'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Encryption Secret')}</FormLabel>
                    <div className='flex min-w-0 items-center gap-2'>
                      <FormControl>
                        <PasswordInput
                          value={field.value}
                          onChange={(event) =>
                            field.onChange(event.target.value)
                          }
                          onBlur={field.onBlur}
                          ref={field.ref}
                          name={field.name}
                          autoComplete='new-password'
                          placeholder={t(
                            'Leave blank to keep the saved secret'
                          )}
                        />
                      </FormControl>
                      <Button
                        type='button'
                        variant='outline'
                        onClick={() =>
                          form.setValue('secret', generateSecret(), {
                            shouldDirty: true,
                            shouldValidate: true,
                          })
                        }
                      >
                        {t('Generate')}
                      </Button>
                    </div>{' '}
                    <FormDescription>
                      {t(
                        'Encrypts the upstream passwords saved for each channel. Use at least 32 characters. Changing it makes every saved upstream password undecryptable; re-enter them in each channel’s SSO settings.'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </SettingsFormGrid>
          </SettingsForm>
        </Form>
      </SettingsSection>

      <ConfirmDialog
        open={confirmSecretOpen}
        onOpenChange={setConfirmSecretOpen}
        title={t('Change the encryption secret?')}
        desc={t(
          'All saved channel SSO passwords were encrypted with the old secret. After saving, they cannot be decrypted until each password is entered again in the channel’s SSO settings.'
        )}
        confirmText={t('Save secret')}
        destructive
        isLoading={updateOption.isPending}
        handleConfirm={() => {
          void handleConfirmSecret()
        }}
      />
    </>
  )
}
