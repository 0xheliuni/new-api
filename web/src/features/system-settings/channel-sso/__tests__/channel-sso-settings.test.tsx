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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createInstance, type i18n } from 'i18next'
import { useState, type ReactNode } from 'react'
import { I18nextProvider } from 'react-i18next'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getChannelSSOStatus } from '@/features/channels/sso/api'
import zh from '@/i18n/locales/zh.json'

import { SettingsPageProvider } from '../../components/settings-page-context'
import {
  ChannelSSOSection,
  type ChannelSSOSettingsValues,
} from '../channel-sso-section'

const { mutateAsync } = vi.hoisted(() => ({ mutateAsync: vi.fn() }))

vi.mock('../../hooks/use-update-option', () => ({
  useUpdateOption: () => ({ mutateAsync, isPending: false }),
}))

vi.mock('@/features/channels/sso/api', () => ({
  getChannelSSOStatus: vi.fn(),
}))

const defaults: ChannelSSOSettingsValues = {
  'channel_sso.proxy_domain': 'old.example.com',
  'channel_sso.scheme': 'https',
  'channel_sso.session_ttl': '7200',
  'channel_sso.secret': '',
  'channel_sso.allow_http_upstream': 'false',
}

const enabledStatus = {
  enabled: true,
  proxy_domain: 'old.example.com',
  scheme: 'https',
  session_ttl: 7200,
  secret_source: 'settings' as const,
}

let testI18n: i18n

function Fixture(props: {
  defaultValues?: Partial<ChannelSSOSettingsValues>
  children?: ReactNode
}) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: false },
          mutations: { retry: false },
        },
      })
  )
  const [router] = useState(() =>
    createRouter({
      routeTree: createRootRoute(),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
  )
  return (
    <I18nextProvider i18n={testI18n}>
      <QueryClientProvider client={client}>
        <RouterContextProvider router={router}>
          <div ref={setContainer} />
          <SettingsPageProvider actionsContainer={container}>
            {props.children ?? (
              <ChannelSSOSection
                defaultValues={{ ...defaults, ...props.defaultValues }}
              />
            )}
          </SettingsPageProvider>
        </RouterContextProvider>
      </QueryClientProvider>
    </I18nextProvider>
  )
}

beforeEach(async () => {
  testI18n = createInstance()
  await testI18n.init({
    lng: 'en',
    fallbackLng: 'en',
    resources: { en: { translation: {} }, zh },
    interpolation: { escapeValue: false },
  })
  mutateAsync.mockReset()
  mutateAsync.mockResolvedValue({ success: true })
  vi.mocked(getChannelSSOStatus).mockReset()
  vi.mocked(getChannelSSOStatus).mockResolvedValue({
    success: true,
    data: enabledStatus,
  })
})

describe('Channel SSO settings', () => {
  it('shows the specific reason the server reports when the feature is disabled', async () => {
    vi.mocked(getChannelSSOStatus).mockResolvedValue({
      success: true,
      data: {
        enabled: false,
        reason:
          'Set the SSO proxy domain in System Settings or SSO_PROXY_DOMAIN in the server environment',
      },
    })

    render(<Fixture />)

    expect(
      await screen.findByText('Channel SSO is not enabled')
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'Set the SSO proxy domain in System Settings or SSO_PROXY_DOMAIN in the server environment'
      )
    ).toBeInTheDocument()
  })

  it('saves a changed proxy domain without touching the saved secret', async () => {
    const user = userEvent.setup()
    render(<Fixture />)
    await screen.findByText('Channel SSO is enabled')

    const domain = screen.getByLabelText('Proxy Domain')
    await user.clear(domain)
    await user.type(domain, 'sso.example.com')
    await user.click(
      screen.getByRole('button', { name: 'Save Channel SSO settings' })
    )

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({
        key: 'channel_sso.proxy_domain',
        value: 'sso.example.com',
      })
    )
    expect(mutateAsync).not.toHaveBeenCalledWith(
      expect.objectContaining({ key: 'channel_sso.secret' })
    )
  })

  it('asks for confirmation before replacing the encryption secret', async () => {
    const user = userEvent.setup()
    const secret = 's'.repeat(48)
    render(<Fixture />)
    await screen.findByText('Channel SSO is enabled')

    await user.type(screen.getByLabelText('Encryption Secret'), secret)
    await user.click(
      screen.getByRole('button', { name: 'Save Channel SSO settings' })
    )

    expect(
      await screen.findByText('Change the encryption secret?')
    ).toBeInTheDocument()
    expect(mutateAsync).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Save secret' }))

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({
        key: 'channel_sso.secret',
        value: secret,
      })
    )
  })

  it('rejects an invalid proxy domain without saving anything', async () => {
    const user = userEvent.setup()
    render(<Fixture />)
    await screen.findByText('Channel SSO is enabled')

    const domain = screen.getByLabelText('Proxy Domain')
    await user.clear(domain)
    await user.type(domain, 'https://sso.example.com')
    await user.click(
      screen.getByRole('button', { name: 'Save Channel SSO settings' })
    )

    expect(
      await screen.findByText(
        'Enter a host or host:port without a scheme, path, or wildcard'
      )
    ).toBeInTheDocument()
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('saves the allow-http-upstream switch as a boolean option', async () => {
    const user = userEvent.setup()
    render(<Fixture />)
    await screen.findByText('Channel SSO is enabled')

    const toggle = screen.getByRole('switch', { name: 'Allow HTTP upstream' })
    expect(toggle).not.toBeChecked()
    await user.click(toggle)
    await user.click(
      screen.getByRole('button', { name: 'Save Channel SSO settings' })
    )

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({
        key: 'channel_sso.allow_http_upstream',
        value: 'true',
      })
    )
  })
})
