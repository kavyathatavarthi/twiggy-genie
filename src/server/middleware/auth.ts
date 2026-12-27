import type { Request, Response, NextFunction } from 'express';
import { prisma } from '../db.js';
import { hashToken, verifyAccessToken } from '../utils/security.js';
import { parseAllergensJson } from '../utils/normalize.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: string;
  diet: string;
  allergens: string[];
  city: string;
  budget: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') return null;
  return parts[1].trim() || null;
}

export async function verifyBearerToken(token: string): Promise<AuthenticatedUser | null> {
  const payload = verifyAccessToken(token);
  if (!payload) return null;

  const session = await prisma.userSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });

  if (!session) return null;
  if (session.expiresAt.getTime() < Date.now()) {
    return null;
  }
  if (!session.user || session.user.id !== payload.sub) return null;

  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
    role: session.user.role,
    diet: session.user.diet,
    allergens: parseAllergensJson(session.user.allergens) ?? [],
    city: session.user.city,
    budget: session.user.budget,
  };
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const token =
      extractBearerToken(req) ??
      (typeof req.query.token === 'string' && req.path.includes('stream') ? req.query.token : null);

    if (!token) {
      res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Missing Bearer authentication token.' },
      });
      return;
    }

    const user = await verifyBearerToken(token);
    if (!user) {
      res.status(401).json({
        error: { code: 'INVALID_TOKEN', message: 'Invalid or expired authentication token.' },
      });
      return;
    }

    req.user = user;
    next();
  } catch {
    res.status(500).json({
      error: { code: 'AUTH_ERROR', message: 'Authentication verification failed.' },
    });
  }
}

