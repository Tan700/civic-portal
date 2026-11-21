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
    display_devanagari_digits: boolean;
}
export declare const DEFAULT_TBD_SETTINGS: AppSettings;
export declare function getSetting<K extends keyof AppSettings>(prisma: PrismaClient, tenantId: string, key: K): Promise<AppSettings[K]>;
export declare function clearSettingsCache(): void;
