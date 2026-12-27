export const CITY_CENTERS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

const EARTH_RADIUS_KM = 6371;
const AVERAGE_CITY_SPEED_KM_PER_MIN = 0.45; // ~27 km/h city delivery speed
const FALLBACK_TRAVEL_MINUTES = 15;

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export interface EtaResult {
  distanceKm: number | null;
  travelMinutes: number;
  prepMinutes: number;
  etaMinutes: number;
  isFallback: boolean;
}

/**
 * Calculates ETA = prep_minutes + distance-based travel time (Haversine).
 * Falls back safely to an explicit default travel time if coordinates are missing.
 */
export function calculateEta(
  prepMinutes: number,
  restLat: number | null | undefined,
  restLng: number | null | undefined,
  userLat: number | null | undefined,
  userLng: number | null | undefined
): EtaResult {
  const validPrep = Math.max(1, Math.round(prepMinutes));
  if (
    restLat == null ||
    restLng == null ||
    userLat == null ||
    userLng == null ||
    !Number.isFinite(restLat) ||
    !Number.isFinite(restLng) ||
    !Number.isFinite(userLat) ||
    !Number.isFinite(userLng)
  ) {
    return {
      distanceKm: null,
      travelMinutes: FALLBACK_TRAVEL_MINUTES,
      prepMinutes: validPrep,
      etaMinutes: validPrep + FALLBACK_TRAVEL_MINUTES,
      isFallback: true,
    };
  }

  const distanceKm = Number(haversineDistanceKm(restLat, restLng, userLat, userLng).toFixed(2));
  // Minimum 5 minutes travel even for very close restaurants; cap unrealistic outliers safely at 60
  const travelMinutes = Math.min(60, Math.max(5, Math.ceil(distanceKm / AVERAGE_CITY_SPEED_KM_PER_MIN)));
  return {
    distanceKm,
    travelMinutes,
    prepMinutes: validPrep,
    etaMinutes: validPrep + travelMinutes,
    isFallback: false,
  };
}

export function getCityCoords(city: string): { lat: number; lng: number } {
  return CITY_CENTERS[city] ?? CITY_CENTERS.Bengaluru;
}

