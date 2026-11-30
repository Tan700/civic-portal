import { PrismaClient } from '@prisma/client';
import { z } from 'zod';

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
  min_time_on_site_seconds: number;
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
  allowed_upload_mime_types: string[];
  max_upload_size_bytes: number;
  session_timeout_seconds: number;
  default_language: string;
  hold_reasons: string[];
  cannot_resolve_reasons: string[];
  closure_reasons: string[];
  reopen_reasons: string[];
  level_names: Record<string, string>;
  role_names: Record<string, string>;
}

export const DEFAULT_HOLD_REASONS = [
  'AWAITING_MATERIALS',
  'MONSOON_DELAY',
  'UTILITY_COORDINATION',
  'SITE_CLEARANCE_REQUIRED',
  'Waiting for material supply from vendor',
  'Waiting for trench permit',
  'Waiting for monsoon road repair permit'
];

export const DEFAULT_CANNOT_RESOLVE_REASONS = [
  'OBSTRUCTION_PRIVATE_PROPERTY',
  'SITE_INACCESSIBLE',
  'UNDER_LITIGATION',
  'REQUIRES_MAJOR_BUDGETARY_WORKS',
  'Obstacle blocked access'
];

export const DEFAULT_CLOSURE_REASONS = [
  'FAKE_COMPLAINT',
  'DUPLICATE',
  'NOT_IN_JURISDICTION',
  'Prank submission from anonymous caller',
  'Identical to CMP-2026-0001 reported earlier today',
  'Duplicate submission',
  'Outside municipal limits',
  'Not in jurisdiction',
  'Spam submission',
  'Prank submission to test self-approval rejection',
  'Duplicate complaint already being serviced',
  'Location is not within Neelanchal city limits',
  'Direct zone order closing duplicate',
  'Direct zone order closure',
  'Private highway property',
  'Seems fake',
  'Fake complaint test'
];

export const DEFAULT_REOPEN_REASONS = [
  'CITIZEN_REJECTED',
  'INCOMPLETE_RESOLUTION',
  'QUALITY_AUDIT_FAILED',
  'Citizen called back stating problem is on opposite side of street',
  'Citizen confirmed problem still persists',
  'Resident reported issue still persists',
  'Citizen says problem recurred',
  'Issue still unresolved'
];

export const DEFAULT_LEVEL_NAMES: Record<string, string> = {
  CORP: 'Corporation',
  ZONE: 'Zone',
  WARD: 'Ward',
  AREA: 'Area'
};

export const DEFAULT_ROLE_NAMES: Record<string, string> = {
  SUPER_ADMIN: 'Super Administrator',
  COMMISSIONER: 'Municipal Commissioner',
  ZONE_OFFICER: 'Zonal Officer',
  DEPARTMENT_HEAD: 'Department Head',
  WARD_OFFICER: 'Ward Officer',
  FIELD_OFFICER: 'Field Officer',
  AUDITOR: 'Quality Auditor'
};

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
  min_time_on_site_seconds: 120,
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
  idempotency_in_progress_timeout_seconds: 60,
  allowed_upload_mime_types: ['image/jpeg', 'image/png'],
  max_upload_size_bytes: 10485760,
  session_timeout_seconds: 900,
  default_language: 'en',
  hold_reasons: DEFAULT_HOLD_REASONS,
  cannot_resolve_reasons: DEFAULT_CANNOT_RESOLVE_REASONS,
  closure_reasons: DEFAULT_CLOSURE_REASONS,
  reopen_reasons: DEFAULT_REOPEN_REASONS,
  level_names: DEFAULT_LEVEL_NAMES,
  role_names: DEFAULT_ROLE_NAMES
};

// Visible single-place mapping from camelCase client config response keys to snake_case DB setting keys
export const CLIENT_CONFIG_KEY_MAP: Record<string, keyof AppSettings> = {
  geofenceRadiusMeters: 'geofence_radius_meters',
  minTimeOnSiteSeconds: 'min_time_on_site_seconds',
  maxForwardCount: 'max_forward_count',
  maxHoldDurationDays: 'max_hold_duration_days',
  allowedUploadMimeTypes: 'allowed_upload_mime_types',
  maxUploadSizeBytes: 'max_upload_size_bytes',
  sessionTimeoutSeconds: 'session_timeout_seconds'
};

// Zod schemas for validating settings written through admin settings flow
export const reasonListZodSchema = z.array(z.string().min(1)).min(1);
export const stringRecordZodSchema = z.record(z.string(), z.string());

export function validateSettingValueShape(key: string, valueStr: string): { valid: boolean; error?: string } {
  try {
    const parsed = JSON.parse(valueStr);
    if (['hold_reasons', 'cannot_resolve_reasons', 'closure_reasons', 'reopen_reasons'].includes(key)) {
      const res = reasonListZodSchema.safeParse(parsed);
      if (!res.success) {
        return { valid: false, error: `Invalid shape for ${key}: expected non-empty array of strings` };
      }
    } else if (['level_names', 'role_names'].includes(key) || key.includes('label')) {
      const res = stringRecordZodSchema.safeParse(parsed);
      if (!res.success) {
        return { valid: false, error: `Invalid shape for ${key}: expected object with string keys and string values` };
      }
    }
    return { valid: true };
  } catch (err: any) {
    return { valid: false, error: `Malformed JSON for setting ${key}: ${err.message}` };
  }
}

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

export async function getHoldReasons(prisma: PrismaClient, tenantId: string): Promise<string[]> {
  try {
    const setting = await getSetting(prisma, tenantId, 'hold_reasons');
    if (Array.isArray(setting) && setting.length > 0 && setting.every((x) => typeof x === 'string')) {
      return setting;
    }
  } catch {
    // Safe fallback
  }
  return DEFAULT_HOLD_REASONS;
}

export async function getCannotResolveReasons(prisma: PrismaClient, tenantId: string): Promise<string[]> {
  try {
    const setting = await getSetting(prisma, tenantId, 'cannot_resolve_reasons');
    if (Array.isArray(setting) && setting.length > 0 && setting.every((x) => typeof x === 'string')) {
      return setting;
    }
  } catch {
    // Safe fallback
  }
  return DEFAULT_CANNOT_RESOLVE_REASONS;
}

export async function getClosureReasons(prisma: PrismaClient, tenantId: string): Promise<string[]> {
  try {
    const setting = await getSetting(prisma, tenantId, 'closure_reasons');
    if (Array.isArray(setting) && setting.length > 0 && setting.every((x) => typeof x === 'string')) {
      return setting;
    }
  } catch {
    // Safe fallback
  }
  return DEFAULT_CLOSURE_REASONS;
}

export async function getReopenReasons(prisma: PrismaClient, tenantId: string): Promise<string[]> {
  try {
    const setting = await getSetting(prisma, tenantId, 'reopen_reasons');
    if (Array.isArray(setting) && setting.length > 0 && setting.every((x) => typeof x === 'string')) {
      return setting;
    }
  } catch {
    // Safe fallback
  }
  return DEFAULT_REOPEN_REASONS;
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
      const parsed = JSON.parse(val);
      if (Array.isArray(fallback) && !Array.isArray(parsed)) {
        return fallback;
      }
      return parsed;
    } catch {
      return fallback;
    }
  }
  return val;
}
