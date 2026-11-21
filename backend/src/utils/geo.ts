/**
 * Calculate distance between two coordinate pairs in meters using Haversine formula.
 * Mirrors PostGIS ST_Distance(geography, geography) behavior.
 */
export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000; // Earth's mean radius in meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Calculate implied speed between two location checks in km/h.
 * Used for impossible travel detection.
 */
export function calculateSpeedKmh(
  lat1: number,
  lon1: number,
  time1: Date,
  lat2: number,
  lon2: number,
  time2: Date
): number {
  const distanceKm = calculateDistanceMeters(lat1, lon1, lat2, lon2) / 1000;
  const timeDiffHours = Math.abs(time2.getTime() - time1.getTime()) / (1000 * 3600);
  if (timeDiffHours <= 0) return distanceKm > 0 ? 999999 : 0;
  return distanceKm / timeDiffHours;
}
