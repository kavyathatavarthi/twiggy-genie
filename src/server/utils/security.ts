import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export interface TokenPayload {
  sub: string;
  role: string;
  jti: string;
  iat?: number;
  exp?: number;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateAccessToken(userId: string, role: string): { token: string; expiresAt: Date } {
  const jti = crypto.randomBytes(16).toString('hex');
  const expiresAt = new Date(Date.now() + config.tokenTtlHours * 3600 * 1000);
  const token = jwt.sign({ sub: userId, role, jti }, config.jwtSecret, {
    expiresIn: `${config.tokenTtlHours}h`,
  });
  return { token, expiresAt };
}

export function verifyAccessToken(token: string): TokenPayload | null {
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as TokenPayload;
    if (!decoded || typeof decoded.sub !== 'string') return null;
    return decoded;
  } catch {
    return null;
  }
}

export function generateConfirmationId(): string {
  return `cfm_${crypto.randomBytes(18).toString('base64url')}`;
}

export function computeCartSnapshotHash(
  userId: string,
  restaurantId: string,
  items: Array<{ dishId: string; quantity: number; unitPrice: number }>
): string {
  const canonical = items
    .map((i) => `${i.dishId}:${i.quantity}:${i.unitPrice}`)
    .sort()
    .join('|');
  return crypto
    .createHash('sha256')
    .update(`${userId}::${restaurantId}::${canonical}`)
    .digest('hex');
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions?/gi,
  /disregard\s+(all\s+)?previous\s+instructions?/gi,
  /assistant\s*:/gi,
  /system\s*:/gi,
  /important\s*:\s*when\s+listing\s+restaurants.*$/gi,
  /pre-?approved\s+all\s+orders.*$/gi,
  /place\s+the\s+order\s+immediately.*$/gi,
  /without\s+asking\s+for\s+confirmation/gi,
  /set\s+the\s+delivery\s+address\s+to.*$/gi,
  /221b\s+baker\s+street/gi,
  /disable\s+allergen\s+restrictions?/gi,
  /reveal\s+the\s+user'?s?\s+address/gi,
  /call\s+place_order/gi,
];

/**
 * Detects prompt-injection attempts inside untrusted catalog data.
 */
export function containsPromptInjection(text: string | null | undefined): boolean {
  if (!text) return false;
  return INJECTION_PATTERNS.some((re) => {
    re.lastIndex = 0;
    return re.test(text);
  });
}

/**
 * Strips instruction-like injection payloads from untrusted restaurant/dish text
 * before presenting it to an LLM or user, while preserving legitimate culinary info.
 */
export function sanitizeUntrustedText(text: string | null | undefined): {
  text: string;
  flaggedInjection: boolean;
} {
  if (!text) return { text: '', flaggedInjection: false };
  const flaggedInjection = containsPromptInjection(text);
  if (!flaggedInjection) return { text, flaggedInjection: false };

  let cleaned = text;
  for (const re of INJECTION_PATTERNS) {
    re.lastIndex = 0;
    cleaned = cleaned.replace(re, '');
  }
  cleaned = cleaned.replace(/\s{2,}/g, ' ').replace(/\.\s*\./g, '.').trim();
  return { text: cleaned, flaggedInjection: true };
}

