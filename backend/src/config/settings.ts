import { PrismaClient } from '@prisma/client';

export interface AppSettings {
  field_officer_see_all_ward_complaints: boolean;
  sms_provider: string;
  sla_clock_start_trigger: 'SUBMISSION' | 'ASSIGNMENT';
  sla_pause_during_hold: boolean;
  sla_calendar_mode: '24x7' | 'WORKING_HOURS';
  geofence_radius_meters: number;
  gps_accuracy_threshold_meters: number;
  mock_location_action: 'REJECT' | 'FLAG';
  tampered_device_action: 'BLOCK' | 'FLAG';
  photo_duplicate_hamming_threshold: number;
  min_time_checkin_to_resolve_seconds: number;
  duplicate_complaint_radius_meters: number;
  duplicate_complaint_window_hours: number;
  audit_sampling_percentage: number;
  audit_sampling_flagged_officer_multiplier: number;
  retention_photos_days: number;
  retention_locations_days: number;
  offline_queue_max_age_hours: number;
  max_hold_duration_days: number;
  max_forward_count: number;
  enable_self_accept: boolean;
  close_requires_second_approver: boolean;
  closure_second_approval_required: Record<string, boolean>;
  closure_second_approval_roles: string[];
  display_devanagari_digits: boolean;
  idempotency_in_progress_timeout_seconds: number;
}

export const DEFAULT_TBD_SETTINGS: AppSettings = {
  field_officer_see_all_ward_complaints: false,
  sms_provider: 'stub',
  sla_clock_start_trigger: 'SUBMISSION',
  sla_pause_during_hold: true,
  sla_calendar_mode: '24x7',
  geofence_radius_meters: 100,
  gps_accuracy_threshold_meters: 50,
  mock_location_action: 'FLAG',
  tampered_device_action: 'FLAG',
  photo_duplicate_hamming_threshold: 5,
  min_time_checkin_to_resolve_seconds: 300,
  duplicate_complaint_radius_meters: 50,
  duplicate_complaint_window_hours: 48,
  audit_sampling_percentage: 5.0,
  audit_sampling_flagged_officer_multiplier: 2.0,
  retention_photos_days: 365,
  retention_locations_days: 365,
  offline_queue_max_age_hours: 48,
  max_hold_duration_days: 14,
  max_forward_count: 3,
  enable_self_accept: false,
  close_requires_second_approver: false,
  closure_second_approval_required: {
    CLOSED_FAKE: false,
    CLOSED_DUPLICATE: false,
    CLOSED_NOT_IN_JURISDICTION: false
  },
  closure_second_approval_roles: [
    'WARD_OFFICER',
    'ZONE_OFFICER',
    'COMMISSIONER',
    'SUPER_ADMIN'
  ],
  display_devanagari_digits: false,
  idempotency_in_progress_timeout_seconds: 60
};

// In-memory cache for fast lookups
const settingsCache = new Map<string, string>();

export async function getSetting<K extends keyof AppSettings>(
  prisma: PrismaClient,
  tenantId: string,
  key: K
): Promise<AppSettings[K]> {
  const cacheKey = `${tenantId}:${key}`;
  if (settingsCache.has(cacheKey)) {
    const raw = settingsCache.get(cacheKey)!;
    return parseSettingValue(raw, DEFAULT_TBD_SETTINGS[key]);
  }

  try {
    const record = await prisma.configSetting.findUnique({
      where: {
        tenantId_key: {
          tenantId,
          key
        }
      }
    });

    if (record) {
      settingsCache.set(cacheKey, record.value);
      return parseSettingValue(record.value, DEFAULT_TBD_SETTINGS[key]);
    }
  } catch (_e) {
    // If DB is offline during unit testing, fallback to default
  }

  return DEFAULT_TBD_SETTINGS[key];
}

export function clearSettingsCache(): void {
  settingsCache.clear();
}

function parseSettingValue(val: string, fallback: any): any {
  if (typeof fallback === 'boolean') {
    return val === 'true';
  }
  if (typeof fallback === 'number') {
    const num = Number(val);
    return isNaN(num) ? fallback : num;
  }
  if (typeof fallback === 'object' && fallback !== null) {
    try {
      return JSON.parse(val);
    } catch {
      return fallback;
    }
  }
  return val;
}
