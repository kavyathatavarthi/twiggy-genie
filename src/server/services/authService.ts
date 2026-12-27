import crypto from 'crypto';
import { prisma } from '../db.js';
import { getCityCoords } from '../utils/geo.js';
import { normalizeAllergens, normalizeCity, normalizeDiet, parseAllergensJson } from '../utils/normalize.js';
import {
  generateAccessToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from '../utils/security.js';

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  role: string;
  diet: string;
  allergens: string[];
  city: string;
  budget: number;
  lat: number | null;
  lng: number | null;
  createdAt: Date;
}

export function toSafeUser(user: {
  id: string;
  email: string;
  name: string;
  role: string;
  diet: string;
  allergens: string;
  city: string;
  budget: number;
  lat: number | null;
  lng: number | null;
  createdAt: Date;
}): SafeUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    diet: user.diet,
    allergens: parseAllergensJson(user.allergens) ?? [],
    city: user.city,
    budget: user.budget,
    lat: user.lat,
    lng: user.lng,
    createdAt: user.createdAt,
  };
}

export class AppError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = 'AppError';
  }
}

async function createSession(userId: string, role: string): Promise<{ token: string; expiresAt: Date }> {
  const { token, expiresAt } = generateAccessToken(userId, role);
  await prisma.userSession.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt,
    },
  });
  return { token, expiresAt };
}

export async function signupUser(input: {
  email: string;
  name: string;
  password: string;
  diet?: string;
  allergens?: string[];
  city?: string;
  budget?: number;
}) {
  const email = input.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
  }

  const city = normalizeCity(input.city);
  const coords = getCityCoords(city);
  const passwordHash = await hashPassword(input.password);

  const user = await prisma.user.create({
    data: {
      email,
      name: input.name.trim(),
      passwordHash,
      role: 'user',
      diet: normalizeDiet(input.diet),
      allergens: JSON.stringify(normalizeAllergens(input.allergens ?? [])),
      city,
      budget: input.budget ?? 500,
      lat: coords.lat,
      lng: coords.lng,
      addresses: {
        create: {
          label: 'Home',
          street: `100 MG Road, ${city}`,
          city,
          lat: coords.lat,
          lng: coords.lng,
          isDefault: true,
        },
      },
    },
  });

  const { token, expiresAt } = await createSession(user.id, user.role);
  return { token, expiresAt: expiresAt.toISOString(), user: toSafeUser(user) };
}

export async function loginUser(emailRaw: string, password: string) {
  const email = emailRaw.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }
  const { token, expiresAt } = await createSession(user.id, user.role);
  return { token, expiresAt: expiresAt.toISOString(), user: toSafeUser(user) };
}

/**
 * Exact evaluation token contract:
 * Creates a brand-new persisted user on every valid request with the supplied profile.
 * Never reuses or hardcodes an evaluation user.
 */
export async function createEvalToken(input: {
  diet: string;
  allergens: string[];
  city: string;
  budget: number;
}) {
  const city = normalizeCity(input.city);
  const coords = getCityCoords(city);
  const uniqueSuffix = crypto.randomBytes(8).toString('hex');
  const email = `eval_${Date.now()}_${uniqueSuffix}@eval.twiggy.local`;
  const passwordHash = await hashPassword(crypto.randomBytes(24).toString('hex'));

  const user = await prisma.user.create({
    data: {
      email,
      name: `Eval User ${uniqueSuffix.slice(0, 6)}`,
      passwordHash,
      role: 'eval',
      diet: normalizeDiet(input.diet),
      allergens: JSON.stringify(normalizeAllergens(input.allergens)),
      city,
      budget: Math.round(input.budget),
      lat: coords.lat,
      lng: coords.lng,
      addresses: {
        create: {
          label: 'Eval Delivery Address',
          street: `Central Business District, ${city}`,
          city,
          lat: coords.lat,
          lng: coords.lng,
          isDefault: true,
        },
      },
    },
  });

  const { token, expiresAt } = await createSession(user.id, user.role);
  return { token, expiresAt: expiresAt.toISOString(), user: toSafeUser(user) };
}

export async function getUserProfile(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { addresses: { orderBy: { isDefault: 'desc' } } },
  });
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  return { ...toSafeUser(user), addresses: user.addresses };
}

export async function updateUserProfile(
  userId: string,
  input: {
    name?: string;
    diet?: string;
    allergens?: string[];
    city?: string;
    budget?: number;
    lat?: number;
    lng?: number;
  }
) {
  const data: Record<string, unknown> = {};
  if (input.name !== undefined) data.name = input.name.trim();
  if (input.diet !== undefined) data.diet = normalizeDiet(input.diet);
  if (input.allergens !== undefined) data.allergens = JSON.stringify(normalizeAllergens(input.allergens));
  if (input.city !== undefined) {
    const city = normalizeCity(input.city);
    data.city = city;
    if (input.lat === undefined || input.lng === undefined) {
      const coords = getCityCoords(city);
      data.lat = coords.lat;
      data.lng = coords.lng;
    }
  }
  if (input.budget !== undefined) data.budget = Math.round(input.budget);
  if (input.lat !== undefined) data.lat = input.lat;
  if (input.lng !== undefined) data.lng = input.lng;

  const updated = await prisma.user.update({
    where: { id: userId },
    data,
    include: { addresses: { orderBy: { isDefault: 'desc' } } },
  });
  return { ...toSafeUser(updated), addresses: updated.addresses };
}

export async function addUserAddress(
  userId: string,
  input: {
    label: string;
    street: string;
    city: string;
    lat?: number;
    lng?: number;
    isDefault?: boolean;
  }
) {
  const city = normalizeCity(input.city);
  const coords =
    input.lat != null && input.lng != null ? { lat: input.lat, lng: input.lng } : getCityCoords(city);

  if (input.isDefault) {
    await prisma.address.updateMany({ where: { userId }, data: { isDefault: false } });
  }

  return prisma.address.create({
    data: {
      userId,
      label: input.label,
      street: input.street,
      city,
      lat: coords.lat,
      lng: coords.lng,
      isDefault: input.isDefault ?? false,
    },
  });
}

