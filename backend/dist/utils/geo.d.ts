/**
 * Calculate distance between two coordinate pairs in meters using Haversine formula.
 * Mirrors PostGIS ST_Distance(geography, geography) behavior.
 */
export declare function calculateDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number;
/**
 * Calculate implied speed between two location checks in km/h.
 * Used for impossible travel detection.
 */
export declare function calculateSpeedKmh(lat1: number, lon1: number, time1: Date, lat2: number, lon2: number, time2: Date): number;
