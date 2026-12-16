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
import { createSectionRegistry } from '../utils/section-registry'
import {
  ChannelSSOSection,
  type ChannelSSOSettingsValues,
} from './channel-sso-section'

const CHANNEL_SSO_SECTIONS = [
  {
    id: 'settings',
    titleKey: 'Channel SSO',
    build: (settings: ChannelSSOSettingsValues) => (
      <ChannelSSOSection defaultValues={settings} />
    ),
  },
]

export const {
  sectionIds: CHANNEL_SSO_SECTION_IDS,
  defaultSection: CHANNEL_SSO_DEFAULT_SECTION,
  getSectionNavItems: getChannelSSOSectionNavItems,
  getSectionContent: getChannelSSOSectionContent,
  getSectionMeta: getChannelSSOSectionMeta,
} = createSectionRegistry({
  sections: CHANNEL_SSO_SECTIONS,
  defaultSection: 'settings',
  basePath: '/system-settings/channel-sso',
  urlStyle: 'path',
})
