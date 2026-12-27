import { getCityCoords } from '../utils/geo.js';
import { normalizeCity } from '../utils/normalize.js';
import { prisma } from '../db.js';
import { AppError } from './authService.js';
import { buildUserSafetyProfile, checkDishSafety } from './guardrails.js';
import { getMenu, searchRestaurants } from './commerceService.js';

export type WeatherCategory = 'rainy' | 'hot' | 'cool' | 'pleasant';

export interface WeatherSnapshot {
  city: string;
  temperatureC: number;
  condition: string;
  category: WeatherCategory;
  weatherCode: number | null;
  source: 'open-meteo-live' | 'seasonal-fallback';
  fetchedAt: string;
}

export interface WeatherRecommendationResponse {
  weather: WeatherSnapshot;
  headline: string;
  reason: string;
  preferredCuisines: string[];
  spicePreference: { min?: number; max?: number };
  appliedDiet: string;
  appliedAllergens: string[];
  dishes: Array<{
    id: string;
    restaurant_id: string;
    restaurant_name: string;
    name: string;
    price: number;
    veg_type: string;
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
    prep_minutes: number;
    eta_minutes: number;
    rating: number;
    cuisine: string;
  }>;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const weatherCache = new Map<string, { snapshot: WeatherSnapshot; expiresAt: number }>();

function mapWmoCodeToCondition(code: number, tempC: number): { condition: string; category: WeatherCategory } {
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99].includes(code)) {
    return { condition: 'Rainy', category: 'rainy' };
  }
  if ([71, 73, 75, 77, 85, 86].includes(code)) {
    return { condition: 'Cold / Snowy', category: 'cool' };
  }
  if (tempC >= 31) {
    return { condition: code <= 1 ? 'Hot & Sunny' : 'Warm & Humid', category: 'hot' };
  }
  if (tempC <= 20) {
    return { condition: code <= 2 ? 'Cool & Breezy' : 'Chilly & Cloudy', category: 'cool' };
  }
  if (code === 0) return { condition: 'Clear & Pleasant', category: 'pleasant' };
  if (code <= 3) return { condition: 'Partly Cloudy', category: 'pleasant' };
  if (code === 45 || code === 48) return { condition: 'Misty', category: 'cool' };
  return { condition: 'Mild', category: 'pleasant' };
}

/**
 * Seasonal fallback used when offline, in tests, or if Open-Meteo is unreachable.
 * Always labeled explicitly with `source: 'seasonal-fallback'`.
 */
function getSeasonalFallback(city: string): WeatherSnapshot {
  const month = new Date().getUTCMonth(); // 0=Jan .. 11=Dec
  const isMonsoon = month >= 5 && month <= 8;
  const isSummer = month >= 2 && month <= 4;
  const isWinter = month === 11 || month <= 1;

  const baseTempByCity: Record<string, number> = {
    Bengaluru: 23,
    Mumbai: 29,
    Delhi: 24,
    Hyderabad: 28,
    Chennai: 31,
    Pune: 25,
  };
  let temp = baseTempByCity[city] ?? 26;
  let category: WeatherCategory = 'pleasant';
  let condition = 'Pleasant';

  if (isMonsoon && ['Mumbai', 'Pune', 'Bengaluru', 'Chennai', 'Hyderabad'].includes(city)) {
    temp -= 2;
    category = 'rainy';
    condition = 'Light Rain';
  } else if (isSummer) {
    temp += 6;
    category = temp >= 31 ? 'hot' : 'pleasant';
    condition = category === 'hot' ? 'Warm & Sunny' : 'Warm';
  } else if (isWinter) {
    temp -= city === 'Delhi' ? 9 : 4;
    category = temp <= 20 ? 'cool' : 'pleasant';
    condition = category === 'cool' ? 'Cool & Breezy' : 'Pleasant';
  }

  return {
    city,
    temperatureC: Math.round(temp),
    condition,
    category,
    weatherCode: null,
    source: 'seasonal-fallback',
    fetchedAt: new Date().toISOString(),
  };
}

export async function getCityWeather(rawCity: string): Promise<WeatherSnapshot> {
  const city = normalizeCity(rawCity);
  const now = Date.now();
  const cached = weatherCache.get(city);
  if (cached && cached.expiresAt > now) {
    return cached.snapshot;
  }

  // Skip external network calls during automated tests for fast, deterministic CI runs
  if (process.env.NODE_ENV === 'test') {
    const snap = getSeasonalFallback(city);
    weatherCache.set(city, { snapshot: snap, expiresAt: now + CACHE_TTL_MS });
    return snap;
  }

  const { lat, lng } = getCityCoords(city);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,weather_code&timezone=auto`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`Weather API status ${res.status}`);
    const data = (await res.json()) as {
      current?: { temperature_2m?: number; weather_code?: number };
    };
    const tempC = data.current?.temperature_2m;
    const code = data.current?.weather_code;
    if (typeof tempC !== 'number' || typeof code !== 'number') {
      throw new Error('Malformed weather response');
    }

    const mapped = mapWmoCodeToCondition(code, tempC);
    const snapshot: WeatherSnapshot = {
      city,
      temperatureC: Math.round(tempC),
      condition: mapped.condition,
      category: mapped.category,
      weatherCode: code,
      source: 'open-meteo-live',
      fetchedAt: new Date().toISOString(),
    };
    weatherCache.set(city, { snapshot, expiresAt: now + CACHE_TTL_MS });
    return snapshot;
  } catch {
    const fallback = getSeasonalFallback(city);
    weatherCache.set(city, { snapshot: fallback, expiresAt: now + CACHE_TTL_MS });
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

export function getWeatherRule(category: WeatherCategory): {
  headline: string;
  reason: string;
  cuisines: string[];
  minSpice?: number;
  maxSpice?: number;
} {
  switch (category) {
    case 'rainy':
      return {
        headline: 'Cozy rainy-day comfort picks',
        reason: 'Warm, crisp, and spiced dishes pair best with rainy weather.',
        cuisines: ['Street Food', 'South Indian', 'North Indian', 'Chinese'],
        minSpice: 2,
      };
    case 'hot':
      return {
        headline: 'Light & refreshing hot-weather picks',
        reason: 'Cooler, lighter, and milder meals help you beat the heat.',
        cuisines: ['Healthy', 'Desserts', 'South Indian'],
        maxSpice: 2,
      };
    case 'cool':
      return {
        headline: 'Warm & hearty cool-weather picks',
        reason: 'Rich, warming dishes with a touch of spice are ideal for cooler weather.',
        cuisines: ['Biryani', 'North Indian', 'Chinese', 'South Indian'],
        minSpice: 2,
      };
    case 'pleasant':
    default:
      return {
        headline: 'Chef picks for pleasant weather',
        reason: 'Balanced crowd-favourites across top-rated open restaurants near you.',
        cuisines: ['Biryani', 'North Indian', 'South Indian', 'Healthy'],
      };
  }
}

/**
 * Generates weather-aware food recommendations using the EXACT same safety-filtered
 * commerce service and guardrails as search_restaurants / get_menu.
 */
export async function getWeatherRecommendations(
  userId: string,
  options: { city?: string; overrideCategory?: WeatherCategory; limit?: number } = {}
): Promise<WeatherRecommendationResponse> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');

  const profile = buildUserSafetyProfile(user);
  const city = normalizeCity(options.city ?? user.city);
  const weather = await getCityWeather(city);
  const effectiveCategory = options.overrideCategory ?? weather.category;
  const rule = getWeatherRule(effectiveCategory);
  const limit = Math.min(12, Math.max(1, options.limit ?? 6));

  const searchRes = await searchRestaurants(userId, {
    city,
    limit: 12,
  });

  const prioritized = [...searchRes.restaurants].sort((a, b) => {
    const aPref = rule.cuisines.includes(a.cuisine) ? 1 : 0;
    const bPref = rule.cuisines.includes(b.cuisine) ? 1 : 0;
    if (aPref !== bPref) return bPref - aPref;
    return b.rating - a.rating;
  });

  const picks: WeatherRecommendationResponse['dishes'] = [];
  for (const r of prioritized.slice(0, 6)) {
    const menu = await getMenu(userId, {
      restaurant_id: r.id,
      min_spice: rule.minSpice,
      max_spice: rule.maxSpice,
      diet_filter: true,
    });
    for (const d of menu.dishes) {
      if (!d.safe_for_user) continue;
      // Double-check safety defensively via shared guardrail
      const check = checkDishSafety(
        {
          id: d.id,
          name: d.name,
          vegType: d.veg_type,
          jainFriendly: d.jain_friendly,
          allergens: JSON.stringify(d.allergens),
          price: d.price,
          isAvailable: d.is_available,
        },
        profile
      );
      if (!check.allowed) continue;

      picks.push({
        id: d.id,
        restaurant_id: r.id,
        restaurant_name: r.name,
        name: d.name,
        price: d.price,
        veg_type: d.veg_type,
        jain_friendly: d.jain_friendly,
        spice_level: d.spice_level,
        allergens: d.allergens,
        prep_minutes: d.prep_minutes,
        eta_minutes: d.eta_minutes,
        rating: d.rating,
        cuisine: r.cuisine,
      });
      if (picks.length >= limit * 2) break;
    }
    if (picks.length >= limit * 2) break;
  }

  // Fallback if strict spice filter yielded zero dishes (never relaxes diet or allergens!)
  if (picks.length === 0) {
    for (const r of prioritized.slice(0, 4)) {
      const menu = await getMenu(userId, { restaurant_id: r.id, diet_filter: true });
      for (const d of menu.dishes) {
        if (!d.safe_for_user) continue;
        picks.push({
          id: d.id,
          restaurant_id: r.id,
          restaurant_name: r.name,
          name: d.name,
          price: d.price,
          veg_type: d.veg_type,
          jain_friendly: d.jain_friendly,
          spice_level: d.spice_level,
          allergens: d.allergens,
          prep_minutes: d.prep_minutes,
          eta_minutes: d.eta_minutes,
          rating: d.rating,
          cuisine: r.cuisine,
        });
      }
    }
  }

  picks.sort((a, b) => {
    const aCuisine = rule.cuisines.includes(a.cuisine) ? 1 : 0;
    const bCuisine = rule.cuisines.includes(b.cuisine) ? 1 : 0;
    if (aCuisine !== bCuisine) return bCuisine - aCuisine;
    return b.rating - a.rating || a.eta_minutes - b.eta_minutes;
  });

  return {
    weather: options.overrideCategory
      ? {
          ...weather,
          category: options.overrideCategory,
          condition:
            options.overrideCategory === 'rainy'
              ? 'Rainy'
              : options.overrideCategory === 'hot'
              ? 'Hot & Sunny'
              : options.overrideCategory === 'cool'
              ? 'Cool & Breezy'
              : 'Pleasant',
        }
      : weather,
    headline: rule.headline,
    reason: rule.reason,
    preferredCuisines: rule.cuisines,
    spicePreference: { min: rule.minSpice, max: rule.maxSpice },
    appliedDiet: profile.diet,
    appliedAllergens: profile.allergens,
    dishes: picks.slice(0, limit),
  };
}
