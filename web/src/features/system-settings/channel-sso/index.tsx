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
import { SettingsPage } from '../components/settings-page'
import type { ChannelSSOSettingsValues } from './channel-sso-section'
import {
  CHANNEL_SSO_DEFAULT_SECTION,
  getChannelSSOSectionContent,
  getChannelSSOSectionMeta,
} from './section-registry'

const defaultChannelSSOSettings: ChannelSSOSettingsValues = {
  'channel_sso.proxy_domain': '',
  'channel_sso.scheme': 'https',
  'channel_sso.session_ttl': '7200',
  'channel_sso.secret': '',
  'channel_sso.allow_http_upstream': 'false',
}

/**
 * The options API returns the registered zero values before anything is
 * saved (empty scheme, session_ttl 0). Show the effective defaults instead
 * so the form never starts with an empty scheme or a zero lifetime.
 */
function resolveChannelSSOSettings(
  settings: ChannelSSOSettingsValues
): ChannelSSOSettingsValues {
  const scheme = settings['channel_sso.scheme']
  const ttl = settings['channel_sso.session_ttl']
  return {
    ...settings,
    'channel_sso.scheme': scheme === 'http' ? 'http' : 'https',
    'channel_sso.session_ttl': ttl === '' || ttl === '0' ? '7200' : ttl,
    'channel_sso.allow_http_upstream':
      settings['channel_sso.allow_http_upstream'] === 'true' ? 'true' : 'false',
  }
}

export function ChannelSSOSettings() {
  return (
    <SettingsPage
      routePath='/_authenticated/system-settings/channel-sso/$section'
      defaultSettings={defaultChannelSSOSettings}
      defaultSection={CHANNEL_SSO_DEFAULT_SECTION}
      getSectionContent={getChannelSSOSectionContent}
      getSectionMeta={getChannelSSOSectionMeta}
      resolveSettings={resolveChannelSSOSettings}
    />
  )
}
