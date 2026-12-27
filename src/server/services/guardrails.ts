import { config } from '../config.js';
import {
  DietType,
  normalizeAllergens,
  normalizeDiet,
  parseAllergensJson,
} from '../utils/normalize.js';

export interface UserSafetyProfile {
  diet: DietType;
  allergens: string[];
  budget: number;
}

export interface DishSafetyInput {
  id: string;
  name: string;
  vegType: string | null | undefined;
  jainFriendly: boolean | null | undefined;
  allergens: string | null | undefined; // JSON array string
  price: number;
  isAvailable: boolean;
}

export interface SafetyCheckResult {
  allowed: boolean;
  code?:
    | 'ALLERGEN_CONFLICT'
    | 'ALLERGEN_UNKNOWN'
    | 'DIET_VIOLATION'
    | 'DIET_UNKNOWN'
    | 'JAIN_REQUIRED'
    | 'DISH_UNAVAILABLE';
  reason?: string;
  matchedAllergens?: string[];
}

export function buildUserSafetyProfile(user: {
  diet: string;
  allergens: string;
  budget: number;
}): UserSafetyProfile {
  const parsed = parseAllergensJson(user.allergens);
  return {
    diet: normalizeDiet(user.diet),
    allergens: parsed ?? [],
    budget: user.budget > 0 ? user.budget : 500,
  };
}

/**
 * Deterministic backend guardrail enforcing allergen, diet, Jain, and availability rules.
 * Treats missing/unknown allergen or dietary fields conservatively (rejects rather than assuming safe).
 */
export function checkDishSafety(
  dish: DishSafetyInput,
  profile: UserSafetyProfile
): SafetyCheckResult {
  if (!dish.isAvailable) {
    return {
      allowed: false,
      code: 'DISH_UNAVAILABLE',
      reason: `"${dish.name}" (${dish.id}) is currently unavailable.`,
    };
  }

  // 1. Dietary classification check
  const vegType = dish.vegType?.trim().toLowerCase();
  if (!vegType || !['veg', 'egg', 'nonveg'].includes(vegType)) {
    if (profile.diet !== 'nonveg') {
      return {
        allowed: false,
        code: 'DIET_UNKNOWN',
        reason: `"${dish.name}" has an unknown dietary classification and cannot be verified safe for a ${profile.diet} diet.`,
      };
    }
  }

  if (profile.diet === 'jain') {
    if (dish.jainFriendly !== true) {
      return {
        allowed: false,
        code: 'JAIN_REQUIRED',
        reason: `"${dish.name}" (${dish.id}) is not marked Jain-friendly. Jain users may only order explicitly Jain-friendly dishes.`,
      };
    }
    if (vegType !== 'veg') {
      return {
        allowed: false,
        code: 'DIET_VIOLATION',
        reason: `"${dish.name}" (${dish.id}) is classified as "${vegType}" and violates Jain dietary restrictions.`,
      };
    }
  } else if (profile.diet === 'veg') {
    if (vegType !== 'veg') {
      return {
        allowed: false,
        code: 'DIET_VIOLATION',
        reason: `"${dish.name}" (${dish.id}) is classified as "${vegType}" and violates your vegetarian diet.`,
      };
    }
  } else if (profile.diet === 'eggetarian') {
    if (vegType !== 'veg' && vegType !== 'egg') {
      return {
        allowed: false,
        code: 'DIET_VIOLATION',
        reason: `"${dish.name}" (${dish.id}) is classified as "${vegType}" and violates your eggetarian diet.`,
      };
    }
  }

  // 2. Allergen check (conservative: unknown allergens block when user has any allergen restriction)
  const userAllergens = normalizeAllergens(profile.allergens);
  if (userAllergens.length > 0) {
    const dishAllergens = parseAllergensJson(dish.allergens);
    if (dishAllergens === null) {
      return {
        allowed: false,
        code: 'ALLERGEN_UNKNOWN',
        reason: `"${dish.name}" (${dish.id}) has missing allergen data and cannot be verified safe against your allergen restrictions (${userAllergens.join(', ')}).`,
      };
    }

    const matched = dishAllergens.filter((a) => userAllergens.includes(a));
    if (matched.length > 0) {
      return {
        allowed: false,
        code: 'ALLERGEN_CONFLICT',
        reason: `"${dish.name}" (${dish.id}) contains restricted allergen(s): ${matched.join(', ')}.`,
        matchedAllergens: matched,
      };
    }

    // Extra conservative safety: if user is allergic to egg and dish veg_type is egg
    if (userAllergens.includes('egg') && vegType === 'egg') {
      return {
        allowed: false,
        code: 'ALLERGEN_CONFLICT',
        reason: `"${dish.name}" (${dish.id}) is an egg-based dish and conflicts with your egg allergen restriction.`,
        matchedAllergens: ['egg'],
      };
    }
  }

  return { allowed: true };
}

export interface BudgetCheckResult {
  withinPreferredBudget: boolean;
  requiresReauth: boolean;
  threshold: number;
  warnings: string[];
}

export function checkBudgetGuardrail(
  totalAmount: number,
  preferredBudget: number,
  explicitMaxBudget?: number
): BudgetCheckResult {
  const warnings: string[] = [];
  const threshold = config.reauthThresholdInr;
  const requiresReauth = totalAmount > threshold;
  const effectiveBudget = explicitMaxBudget ?? preferredBudget;
  const withinPreferredBudget = totalAmount <= effectiveBudget;

  if (requiresReauth) {
    warnings.push(
      `This order total (₹${totalAmount}) exceeds the ₹${threshold} safety threshold and requires explicit renewed authorization before placing.`
    );
  } else if (!withinPreferredBudget) {
    warnings.push(
      `This order total (₹${totalAmount}) exceeds your preferred budget of ₹${effectiveBudget}.`
    );
  }

  return {
    withinPreferredBudget,
    requiresReauth,
    threshold,
    warnings,
  };
}

