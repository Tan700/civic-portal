"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_TBD_SETTINGS = void 0;
exports.getSetting = getSetting;
exports.clearSettingsCache = clearSettingsCache;
exports.DEFAULT_TBD_SETTINGS = {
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
    close_requires_second_approver: true,
    display_devanagari_digits: false
};
// In-memory cache for fast lookups
const settingsCache = new Map();
async function getSetting(prisma, tenantId, key) {
    const cacheKey = `${tenantId}:${key}`;
    if (settingsCache.has(cacheKey)) {
        const raw = settingsCache.get(cacheKey);
        return parseSettingValue(raw, exports.DEFAULT_TBD_SETTINGS[key]);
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
            return parseSettingValue(record.value, exports.DEFAULT_TBD_SETTINGS[key]);
        }
    }
    catch (_e) {
        // If DB is offline during unit testing, fallback to default
    }
    return exports.DEFAULT_TBD_SETTINGS[key];
}
function clearSettingsCache() {
    settingsCache.clear();
}
function parseSettingValue(val, fallback) {
    if (typeof fallback === 'boolean') {
        return val === 'true';
    }
    if (typeof fallback === 'number') {
        const num = Number(val);
        return isNaN(num) ? fallback : num;
    }
    return val;
}
