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
import { SystemBehaviorSection } from '../general/system-behavior-section'
import { VolcAssetSettingsSection } from '../general/volc-asset-settings-section'
import { EmailSettingsSection } from '../integrations/email-settings-section'
import { ImageDetectionSection } from '../integrations/image-detection-section'
import { MonitoringSettingsSection } from '../integrations/monitoring-settings-section'
import { WorkerSettingsSection } from '../integrations/worker-settings-section'
import { LogSettingsSection } from '../maintenance/log-settings-section'
import { PerformanceSection } from '../maintenance/performance-section'
import { UpdateCheckerSection } from '../maintenance/update-checker-section'
import type { OperationsSettings } from '../types'
import { createSectionRegistry } from '../utils/section-registry'
import { AutoCreateUserSection } from './auto-create-user-section'

const OPERATIONS_SECTIONS = [
  {
    id: 'behavior',
    titleKey: 'System Behavior',
    build: (settings: OperationsSettings) => (
      <SystemBehaviorSection
        defaultValues={{
          DefaultCollapseSidebar: settings.DefaultCollapseSidebar,
          DemoSiteEnabled: settings.DemoSiteEnabled,
          SelfUseModeEnabled: settings.SelfUseModeEnabled,
          CostAccountingEnabled: settings.CostAccountingEnabled,
          AvailabilityMonitorEnabled: settings.AvailabilityMonitorEnabled,
        }}
      />
    ),
  },
  {
    id: 'alerts',
    titleKey: 'Model performance metrics',
    build: (settings: OperationsSettings) => (
      <MonitoringSettingsSection
        defaultValues={{
          'perf_metrics_setting.enabled':
            settings['perf_metrics_setting.enabled'] ?? true,
          'perf_metrics_setting.flush_interval':
            settings['perf_metrics_setting.flush_interval'] ?? 5,
          'perf_metrics_setting.bucket_time':
            settings['perf_metrics_setting.bucket_time'] ?? 'hour',
          'perf_metrics_setting.retention_days':
            settings['perf_metrics_setting.retention_days'] ?? 0,
        }}
      />
    ),
  },
  {
    id: 'email',
    titleKey: 'Email & Notifications',
    build: (settings: OperationsSettings) => (
      <EmailSettingsSection
        defaultValues={{
          QuotaRemindEnabled: settings.QuotaRemindEnabled,
          QuotaRemindThreshold: settings.QuotaRemindThreshold,
          EmailProvider: settings.EmailProvider,
          ResendApiKey: settings.ResendApiKey,
          ResendKeyConfigured: settings.ResendKeyConfigured,
          ResendFrom: settings.ResendFrom,
          SMTPServer: settings.SMTPServer,
          SMTPPort: settings.SMTPPort,
          SMTPAccount: settings.SMTPAccount,
          SMTPFrom: settings.SMTPFrom,
          SMTPToken: settings.SMTPToken,
          SMTPSSLEnabled: settings.SMTPSSLEnabled,
          SMTPStartTLSEnabled: settings.SMTPStartTLSEnabled,
          SMTPInsecureSkipVerify: settings.SMTPInsecureSkipVerify,
          SMTPForceAuthLogin: settings.SMTPForceAuthLogin,
        }}
      />
    ),
  },
  {
    id: 'worker',
    titleKey: 'Worker Proxy',
    build: (settings: OperationsSettings) => (
      <WorkerSettingsSection
        defaultValues={{
          WorkerUrl: settings.WorkerUrl,
          WorkerValidKey: settings.WorkerValidKey,
          WorkerAllowHttpImageRequestEnabled:
            settings.WorkerAllowHttpImageRequestEnabled,
        }}
      />
    ),
  },
  {
    id: 'logs',
    titleKey: 'Log Maintenance',
    build: (settings: OperationsSettings) => (
      <LogSettingsSection
        defaultValues={{
          LogConsumeEnabled: Boolean(settings.LogConsumeEnabled),
          'log_setting.user_export_enabled':
            settings['log_setting.user_export_enabled'] ?? true,
          'log_setting.max_range_days':
            settings['log_setting.max_range_days'] ?? 365,
          'system_task_setting.retention_days':
            settings['system_task_setting.retention_days'] ?? 30,
        }}
      />
    ),
  },
  {
    id: 'performance',
    titleKey: 'Performance',
    build: (settings: OperationsSettings) => (
      <PerformanceSection
        defaultValues={{
          'performance_setting.disk_cache_enabled':
            settings['performance_setting.disk_cache_enabled'] ?? false,
          'performance_setting.disk_cache_threshold_mb':
            settings['performance_setting.disk_cache_threshold_mb'] ?? 10,
          'performance_setting.disk_cache_max_size_mb':
            settings['performance_setting.disk_cache_max_size_mb'] ?? 1024,
          'performance_setting.disk_cache_path':
            settings['performance_setting.disk_cache_path'] ?? '',
          'performance_setting.monitor_enabled':
            settings['performance_setting.monitor_enabled'] ?? false,
          'performance_setting.monitor_cpu_threshold':
            settings['performance_setting.monitor_cpu_threshold'] ?? 90,
          'performance_setting.monitor_memory_threshold':
            settings['performance_setting.monitor_memory_threshold'] ?? 90,
          'performance_setting.monitor_disk_threshold':
            settings['performance_setting.monitor_disk_threshold'] ?? 95,
        }}
      />
    ),
  },
  {
    id: 'auto-create-user',
    titleKey: 'Auto Create User',
    build: (settings: OperationsSettings) => {
      // Narrow the suffix charset / password mode strings to the literal-union
      // expected by the section's Zod schema. Unknown values from older
      // deployments fall back to safe defaults so the form never refuses to mount.
      const charset =
        settings['auto_create_user_setting.username_suffix_charset']
      const passwordMode = settings['auto_create_user_setting.password_mode']
      return (
        <AutoCreateUserSection
          defaultValues={{
            auto_create_user_setting: {
              username_prefix:
                settings['auto_create_user_setting.username_prefix'],
              username_suffix_length:
                settings['auto_create_user_setting.username_suffix_length'],
              username_suffix_charset:
                charset === 'digits' || charset === 'letters'
                  ? charset
                  : 'alphanumeric',
              password_mode:
                passwordMode === 'random' ? 'random' : 'same_as_username',
              random_password_length:
                settings['auto_create_user_setting.random_password_length'],
              default_quota: settings['auto_create_user_setting.default_quota'],
              default_group: settings['auto_create_user_setting.default_group'],
              site_url: settings['auto_create_user_setting.site_url'],
              copy_templates:
                settings['auto_create_user_setting.copy_templates'],
            },
          }}
        />
      )
    },
  },
  {
    id: 'volc-asset',
    titleKey: 'Asset Library Limit',
    build: (settings: OperationsSettings) => (
      <VolcAssetSettingsSection
        defaultValues={{
          enabled: settings['volc_asset_setting.enabled'],
          defaultAssetLimit: settings['volc_asset_setting.default_asset_limit'],
          countAssetGroups: settings['volc_asset_setting.count_asset_groups'],
        }}
      />
    ),
  },
  {
    id: 'image-detection',
    titleKey: 'Image Detection',
    build: (settings: OperationsSettings) => (
      <ImageDetectionSection
        defaultValues={{
          'image_detection_setting.global_enabled':
            settings['image_detection_setting.global_enabled'] ?? false,
          'image_detection_setting.global_sample_rate':
            settings['image_detection_setting.global_sample_rate'] ?? 1.0,
          'image_detection_setting.scheduled_enabled':
            settings['image_detection_setting.scheduled_enabled'] ?? false,
          'image_detection_setting.scheduled_cron':
            settings['image_detection_setting.scheduled_cron'] ?? '0 */2 * * *',
          'image_detection_setting.scheduled_batch_limit':
            settings['image_detection_setting.scheduled_batch_limit'] ?? 200,
          'image_detection_setting.channel_scope':
            settings['image_detection_setting.channel_scope'] ?? 'all',
          'image_detection_setting.selected_channel_ids':
            settings['image_detection_setting.selected_channel_ids'] ?? [],
          'image_detection_setting.check_resolution':
            settings['image_detection_setting.check_resolution'] ?? true,
          'image_detection_setting.check_c2pa':
            settings['image_detection_setting.check_c2pa'] ?? true,
          'image_detection_setting.check_synth_id':
            settings['image_detection_setting.check_synth_id'] ?? true,
          'image_detection_setting.synth_id_force':
            settings['image_detection_setting.synth_id_force'] ?? false,
          // Never returned by the options API; the field only takes a new key.
          'image_detection_setting.provenance_api_key': '',
          'image_detection_setting.synth_id_rate_per_minute':
            settings['image_detection_setting.synth_id_rate_per_minute'] ?? 50,
          'image_detection_setting.synth_id_rate_per_day':
            settings['image_detection_setting.synth_id_rate_per_day'] ?? 500,
          'image_detection_setting.c2pa_tool_path':
            settings['image_detection_setting.c2pa_tool_path'] ?? '',
          'image_detection_setting.c2pa_timeout_seconds':
            settings['image_detection_setting.c2pa_timeout_seconds'] ?? 3,
        }}
      />
    ),
  },
  {
    id: 'update-checker',
    titleKey: 'System maintenance',
    build: (
      _settings: OperationsSettings,
      currentVersion?: string | null,
      startTime?: number | null
    ) => (
      <UpdateCheckerSection
        currentVersion={currentVersion}
        startTime={startTime}
      />
    ),
  },
] as const

export type OperationsSectionId = (typeof OPERATIONS_SECTIONS)[number]['id']

const operationsRegistry = createSectionRegistry<
  OperationsSectionId,
  OperationsSettings,
  [string | null | undefined, number | null | undefined]
>({
  sections: OPERATIONS_SECTIONS,
  defaultSection: 'behavior',
  basePath: '/system-settings/operations',
  urlStyle: 'path',
})

export const OPERATIONS_SECTION_IDS = operationsRegistry.sectionIds
export const OPERATIONS_DEFAULT_SECTION = operationsRegistry.defaultSection
export const getOperationsSectionNavItems =
  operationsRegistry.getSectionNavItems
export const getOperationsSectionContent = operationsRegistry.getSectionContent
export const getOperationsSectionMeta = operationsRegistry.getSectionMeta
