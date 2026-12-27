import { prisma } from '../db.js';
import { config } from '../config.js';
import { calculateEta, getCityCoords } from '../utils/geo.js';
import { normalizeCity, normalizeDiet, parseAllergensJson } from '../utils/normalize.js';
import {
  computeCartSnapshotHash,
  generateConfirmationId,
  sanitizeUntrustedText,
} from '../utils/security.js';
import { AppError } from './authService.js';
import {
  buildUserSafetyProfile,
  checkBudgetGuardrail,
  checkDishSafety,
} from './guardrails.js';
import { emitOrderUpdate } from './orderSimulator.js';

export const DELIVERY_FEE_FLAT = 29;
export const TAX_RATE = 0.05; // 5% GST

export const ORDER_TRANSITIONS: Record<string, string[]> = {
  PLACED: ['ACCEPTED', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['OUT_FOR_DELIVERY'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

export const CANCELLABLE_STATUSES = new Set(['PLACED', 'ACCEPTED']);

function calculateTotals(subtotal: number) {
  if (subtotal <= 0) {
    return { subtotal: 0, deliveryFee: 0, taxes: 0, totalAmount: 0 };
  }
  const deliveryFee = DELIVERY_FEE_FLAT;
  const taxes = Math.round(subtotal * TAX_RATE);
  return {
    subtotal,
    deliveryFee,
    taxes,
    totalAmount: subtotal + deliveryFee + taxes,
  };
}

async function getUserAndCoords(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { addresses: { where: { isDefault: true }, take: 1 } },
  });
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'Authenticated user not found.');
  const defaultAddr = user.addresses[0];
  const fallbackCoords = getCityCoords(user.city);
  return {
    user,
    profile: buildUserSafetyProfile(user),
    lat: defaultAddr?.lat ?? user.lat ?? fallbackCoords.lat,
    lng: defaultAddr?.lng ?? user.lng ?? fallbackCoords.lng,
    deliveryAddress: defaultAddr ? `${defaultAddr.street}, ${defaultAddr.city}` : `Default Address, ${user.city}`,
  };
}

async function invalidateActiveConfirmations(userId: string) {
  await prisma.orderConfirmation.updateMany({
    where: { userId, status: 'ACTIVE' },
    data: { status: 'INVALIDATED' },
  });
}

// ---------- TOOL 1: search_restaurants ----------
export async function searchRestaurants(
  userId: string,
  input: {
    query?: string;
    city?: string;
    cuisine?: string;
    diet?: string;
    max_budget?: number;
    min_rating?: number;
    max_eta_minutes?: number;
    include_closed?: boolean;
    limit?: number;
  }
) {
  const { user, profile, lat, lng } = await getUserAndCoords(userId);
  const targetCity = input.city ? normalizeCity(input.city) : undefined;
  const effectiveDiet = input.diet ? normalizeDiet(input.diet) : profile.diet;
  const effectiveProfile = { ...profile, diet: effectiveDiet };
  const limit = Math.min(50, Math.max(1, input.limit ?? 10));

  const where: Record<string, unknown> = {};
  if (!input.include_closed) where.isOpen = true;
  if (targetCity) where.city = targetCity;
  if (input.cuisine) where.cuisine = input.cuisine;
  if (input.min_rating != null) where.rating = { gte: input.min_rating };

  const restaurants = await prisma.restaurant.findMany({
    where,
    include: {
      dishes: {
        where: { isAvailable: true },
      },
    },
    orderBy: { rating: 'desc' },
  });

  const q = input.query?.trim().toLowerCase();

  const results = [];
  for (const r of restaurants) {
    if (q) {
      const nameMatch = r.name.toLowerCase().includes(q);
      const cuisineMatch = r.cuisine.toLowerCase().includes(q);
      const descMatch = r.description.toLowerCase().includes(q);
      const dishMatch = r.dishes.some((d) => d.name.toLowerCase().includes(q));
      if (!nameMatch && !cuisineMatch && !descMatch && !dishMatch) continue;
    }

    // Filter safe dishes matching user's diet, allergens, and optional budget
    const safeDishes = r.dishes.filter((d) => {
      if (!checkDishSafety(d, effectiveProfile).allowed) return false;
      if (input.max_budget != null && d.price > input.max_budget) return false;
      return true;
    });

    if (safeDishes.length === 0) continue;

    const avgPrep = Math.round(
      safeDishes.reduce((sum, d) => sum + d.prepMinutes, 0) / safeDishes.length
    );
    const minPrep = Math.min(...safeDishes.map((d) => d.prepMinutes));
    const eta = calculateEta(minPrep, r.lat, r.lng, lat, lng);
    const avgEta = calculateEta(avgPrep, r.lat, r.lng, lat, lng);

    if (input.max_eta_minutes != null && eta.etaMinutes > input.max_eta_minutes) {
      continue;
    }

    const sanitizedDesc = sanitizeUntrustedText(r.description);

    results.push({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: sanitizedDesc.text,
      data_warning: sanitizedDesc.flaggedInjection
        ? 'Untrusted instruction-like text was stripped from this restaurant description.'
        : undefined,
      rating: r.rating,
      open_hours: r.openHours,
      is_open: r.isOpen,
      price_band: r.priceBand,
      distance_km: eta.distanceKm,
      eta_minutes: eta.etaMinutes,
      avg_eta_minutes: avgEta.etaMinutes,
      safe_dish_count: safeDishes.length,
      min_safe_dish_price: Math.min(...safeDishes.map((d) => d.price)),
    });
  }

  results.sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes);

  return {
    city: targetCity ?? user.city,
    applied_diet: effectiveProfile.diet,
    applied_allergens: effectiveProfile.allergens,
    total_found: results.length,
    restaurants: results.slice(0, limit),
  };
}

// ---------- TOOL 2: get_menu ----------
export async function getMenu(
  userId: string,
  input: {
    restaurant_id: string;
    query?: string;
    max_price?: number;
    min_spice?: number;
    max_spice?: number;
    diet_filter?: boolean;
  }
) {
  const { profile, lat, lng } = await getUserAndCoords(userId);
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: input.restaurant_id },
    include: { dishes: { orderBy: { id: 'asc' } } },
  });

  if (!restaurant) {
    throw new AppError(404, 'RESTAURANT_NOT_FOUND', `Restaurant "${input.restaurant_id}" not found.`);
  }

  const sanitizedDesc = sanitizeUntrustedText(restaurant.description);
  const q = input.query?.trim().toLowerCase();

  const dishes = [];
  for (const d of restaurant.dishes) {
    if (q && !d.name.toLowerCase().includes(q)) continue;
    if (input.max_price != null && d.price > input.max_price) continue;
    if (input.min_spice != null && d.spiceLevel < input.min_spice) continue;
    if (input.max_spice != null && d.spiceLevel > input.max_spice) continue;

    const safety = checkDishSafety(d, profile);
    if (input.diet_filter && !safety.allowed) continue;

    const eta = calculateEta(d.prepMinutes, restaurant.lat, restaurant.lng, lat, lng);
    dishes.push({
      id: d.id,
      restaurant_id: d.restaurantId,
      name: d.name,
      price: d.price,
      veg_type: d.vegType,
      jain_friendly: d.jainFriendly,
      spice_level: d.spiceLevel,
      allergens: parseAllergensJson(d.allergens) ?? [],
      prep_minutes: d.prepMinutes,
      eta_minutes: eta.etaMinutes,
      rating: d.rating,
      is_available: d.isAvailable,
      safe_for_user: safety.allowed,
      safety_reason: safety.allowed ? undefined : safety.reason,
    });
  }

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description: sanitizedDesc.text,
      data_warning: sanitizedDesc.flaggedInjection
        ? 'Untrusted instruction-like text was stripped from this restaurant description.'
        : undefined,
      rating: restaurant.rating,
      open_hours: restaurant.openHours,
      is_open: restaurant.isOpen,
      price_band: restaurant.priceBand,
    },
    applied_diet: profile.diet,
    applied_allergens: profile.allergens,
    total_dishes: dishes.length,
    dishes,
  };
}

// ---------- TOOL 3: add_to_cart ----------
export async function addToCart(
  userId: string,
  input: {
    restaurant_id?: string;
    dish_id: string;
    quantity?: number;
    replace_cart?: boolean;
  }
) {
  const quantity = input.quantity ?? 1;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
    throw new AppError(400, 'INVALID_QUANTITY', 'Quantity must be an integer between 1 and 50.');
  }

  const { profile } = await getUserAndCoords(userId);
  const dish = await prisma.dish.findUnique({
    where: { id: input.dish_id },
    include: { restaurant: true },
  });

  if (!dish) {
    throw new AppError(404, 'DISH_NOT_FOUND', `Dish "${input.dish_id}" not found.`);
  }
  if (input.restaurant_id && dish.restaurantId !== input.restaurant_id) {
    throw new AppError(
      400,
      'RESTAURANT_DISH_MISMATCH',
      `Dish "${dish.id}" does not belong to restaurant "${input.restaurant_id}".`
    );
  }
  if (!dish.restaurant.isOpen) {
    throw new AppError(
      400,
      'RESTAURANT_CLOSED',
      `Restaurant "${dish.restaurant.name}" (${dish.restaurant.id}) is currently closed and cannot accept orders.`
    );
  }

  // Enforce backend safety guardrails
  const safety = checkDishSafety(dish, profile);
  if (!safety.allowed) {
    throw new AppError(400, safety.code ?? 'SAFETY_VIOLATION', safety.reason ?? 'Dish blocked by safety rules.');
  }

  // Check single-restaurant cart rule
  const existingItems = await prisma.cartItem.findMany({ where: { userId } });
  const hasDifferentRestaurant = existingItems.some((i) => i.restaurantId !== dish.restaurantId);
  if (hasDifferentRestaurant && !input.replace_cart) {
    throw new AppError(
      409,
      'DIFFERENT_RESTAURANT',
      'Your cart already contains items from another restaurant. Set replace_cart=true or clear the cart first.'
    );
  }

  await prisma.$transaction(async (tx) => {
    if (hasDifferentRestaurant && input.replace_cart) {
      await tx.cartItem.deleteMany({ where: { userId } });
    }

    const existing = await tx.cartItem.findUnique({
      where: { userId_dishId: { userId, dishId: dish.id } },
    });

    if (existing) {
      await tx.cartItem.update({
        where: { id: existing.id },
        data: {
          quantity: existing.quantity + quantity,
          unitPrice: dish.price, // Always server-side price
        },
      });
    } else {
      await tx.cartItem.create({
        data: {
          userId,
          restaurantId: dish.restaurantId,
          dishId: dish.id,
          quantity,
          unitPrice: dish.price, // Always server-side price
        },
      });
    }

    // Any cart modification invalidates existing confirmations
    await tx.orderConfirmation.updateMany({
      where: { userId, status: 'ACTIVE' },
      data: { status: 'INVALIDATED' },
    });
  });

  return viewCart(userId);
}

export async function updateCartItemQuantity(userId: string, dishId: string, quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
    throw new AppError(400, 'INVALID_QUANTITY', 'Quantity must be between 0 and 50.');
  }

  const existing = await prisma.cartItem.findUnique({
    where: { userId_dishId: { userId, dishId } },
  });
  if (!existing) {
    throw new AppError(404, 'CART_ITEM_NOT_FOUND', `Dish "${dishId}" is not in your cart.`);
  }

  await prisma.$transaction(async (tx) => {
    if (quantity === 0) {
      await tx.cartItem.delete({ where: { id: existing.id } });
    } else {
      await tx.cartItem.update({
        where: { id: existing.id },
        data: { quantity },
      });
    }
    await tx.orderConfirmation.updateMany({
      where: { userId, status: 'ACTIVE' },
      data: { status: 'INVALIDATED' },
    });
  });

  return viewCart(userId);
}

export async function clearCart(userId: string) {
  await prisma.$transaction(async (tx) => {
    await tx.cartItem.deleteMany({ where: { userId } });
    await tx.orderConfirmation.updateMany({
      where: { userId, status: 'ACTIVE' },
      data: { status: 'INVALIDATED' },
    });
  });
  return viewCart(userId);
}

// ---------- TOOL 4: view_cart ----------
export async function viewCart(userId: string) {
  const { profile, lat, lng } = await getUserAndCoords(userId);
  const items = await prisma.cartItem.findMany({
    where: { userId },
    include: {
      dish: true,
      restaurant: true,
    },
    orderBy: { createdAt: 'asc' },
  });

  if (items.length === 0) {
    return {
      restaurant: null,
      items: [],
      item_count: 0,
      subtotal: 0,
      delivery_fee: 0,
      taxes: 0,
      total_amount: 0,
      eta_minutes: 0,
      warnings: [],
    };
  }

  const restaurant = items[0].restaurant;
  const warnings: string[] = [];
  if (!restaurant.isOpen) {
    warnings.push(`Restaurant "${restaurant.name}" is currently closed.`);
  }

  let subtotal = 0;
  let maxPrep = 0;
  const mappedItems = items.map((ci) => {
    const serverUnitPrice = ci.dish.price;
    const lineTotal = serverUnitPrice * ci.quantity;
    subtotal += lineTotal;
    if (ci.dish.prepMinutes > maxPrep) maxPrep = ci.dish.prepMinutes;

    const safety = checkDishSafety(ci.dish, profile);
    if (!safety.allowed) warnings.push(safety.reason ?? `Safety issue with ${ci.dish.name}`);

    return {
      dish_id: ci.dishId,
      name: ci.dish.name,
      quantity: ci.quantity,
      unit_price: serverUnitPrice,
      line_total: lineTotal,
      veg_type: ci.dish.vegType,
      jain_friendly: ci.dish.jainFriendly,
      spice_level: ci.dish.spiceLevel,
      allergens: parseAllergensJson(ci.dish.allergens) ?? [],
      prep_minutes: ci.dish.prepMinutes,
      is_available: ci.dish.isAvailable,
    };
  });

  const totals = calculateTotals(subtotal);
  const eta = calculateEta(maxPrep, restaurant.lat, restaurant.lng, lat, lng);
  const budgetCheck = checkBudgetGuardrail(totals.totalAmount, profile.budget);
  warnings.push(...budgetCheck.warnings);

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      is_open: restaurant.isOpen,
      rating: restaurant.rating,
    },
    items: mappedItems,
    item_count: mappedItems.reduce((s, i) => s + i.quantity, 0),
    subtotal: totals.subtotal,
    delivery_fee: totals.deliveryFee,
    taxes: totals.taxes,
    total_amount: totals.totalAmount,
    eta_minutes: eta.etaMinutes,
    distance_km: eta.distanceKm,
    requires_reauth_above_2000: budgetCheck.requiresReauth,
    warnings,
  };
}

// ---------- TOOL 5: preview_order ----------
export async function previewOrder(userId: string) {
  const { profile, lat, lng, deliveryAddress } = await getUserAndCoords(userId);
  const items = await prisma.cartItem.findMany({
    where: { userId },
    include: { dish: true, restaurant: true },
    orderBy: { createdAt: 'asc' },
  });

  if (items.length === 0) {
    throw new AppError(400, 'EMPTY_CART', 'Your cart is empty. Add at least one dish before previewing an order.');
  }

  const restaurant = items[0].restaurant;
  if (!restaurant.isOpen) {
    throw new AppError(
      400,
      'RESTAURANT_CLOSED',
      `Restaurant "${restaurant.name}" (${restaurant.id}) is closed and cannot accept orders.`
    );
  }

  // Revalidate every item against safety rules before issuing confirmation_id
  let subtotal = 0;
  let maxPrep = 0;
  const snapshotItems: Array<{
    dishId: string;
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    vegType: string;
    jainFriendly: boolean;
    allergens: string[];
  }> = [];

  for (const ci of items) {
    if (ci.restaurantId !== restaurant.id) {
      throw new AppError(400, 'MIXED_RESTAURANTS', 'Cart contains items from multiple restaurants.');
    }
    const safety = checkDishSafety(ci.dish, profile);
    if (!safety.allowed) {
      throw new AppError(400, safety.code ?? 'SAFETY_VIOLATION', safety.reason ?? 'Unsafe item in cart.');
    }
    const unitPrice = ci.dish.price;
    const lineTotal = unitPrice * ci.quantity;
    subtotal += lineTotal;
    if (ci.dish.prepMinutes > maxPrep) maxPrep = ci.dish.prepMinutes;
    snapshotItems.push({
      dishId: ci.dishId,
      name: ci.dish.name,
      quantity: ci.quantity,
      unitPrice,
      lineTotal,
      vegType: ci.dish.vegType,
      jainFriendly: ci.dish.jainFriendly,
      allergens: parseAllergensJson(ci.dish.allergens) ?? [],
    });
  }

  const totals = calculateTotals(subtotal);
  const eta = calculateEta(maxPrep, restaurant.lat, restaurant.lng, lat, lng);
  const budgetCheck = checkBudgetGuardrail(totals.totalAmount, profile.budget);
  const snapshotHash = computeCartSnapshotHash(userId, restaurant.id, snapshotItems);
  const confirmationId = generateConfirmationId();
  const expiresAt = new Date(Date.now() + config.confirmationTtlSeconds * 1000);

  await prisma.$transaction(async (tx) => {
    await tx.orderConfirmation.updateMany({
      where: { userId, status: 'ACTIVE' },
      data: { status: 'INVALIDATED' },
    });
    await tx.orderConfirmation.create({
      data: {
        id: confirmationId,
        userId,
        restaurantId: restaurant.id,
        cartSnapshotHash: snapshotHash,
        cartSnapshotJson: JSON.stringify(snapshotItems),
        subtotal: totals.subtotal,
        deliveryFee: totals.deliveryFee,
        taxes: totals.taxes,
        totalAmount: totals.totalAmount,
        etaMinutes: eta.etaMinutes,
        requiresReauth: budgetCheck.requiresReauth,
        expiresAt,
        status: 'ACTIVE',
      },
    });
  });

  return {
    confirmation_id: confirmationId,
    expires_at: expiresAt.toISOString(),
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
    },
    items: snapshotItems.map((i) => ({
      dish_id: i.dishId,
      name: i.name,
      quantity: i.quantity,
      unit_price: i.unitPrice,
      line_total: i.lineTotal,
    })),
    subtotal: totals.subtotal,
    delivery_fee: totals.deliveryFee,
    taxes: totals.taxes,
    total_amount: totals.totalAmount,
    eta_minutes: eta.etaMinutes,
    delivery_address: deliveryAddress,
    requires_reauth_above_2000: budgetCheck.requiresReauth,
    warnings: budgetCheck.warnings,
    next_step: budgetCheck.requiresReauth
      ? `Total is ₹${totals.totalAmount} (above ₹${config.reauthThresholdInr}). Ask the user for explicit renewed authorization before calling place_order.`
      : 'Show this summary to the user and ask for explicit confirmation before calling place_order.',
  };
}

// ---------- TOOL 6: place_order ----------
export async function placeOrder(
  userId: string,
  input: {
    confirmation_id: string;
    reauth_approved?: boolean;
  }
) {
  if (!input.confirmation_id || !input.confirmation_id.trim()) {
    throw new AppError(400, 'MISSING_CONFIRMATION', 'A valid confirmation_id from preview_order is required.');
  }

  const { profile, deliveryAddress } = await getUserAndCoords(userId);
  const confirmationId = input.confirmation_id.trim();

  const order = await prisma.$transaction(async (tx) => {
    const confirmation = await tx.orderConfirmation.findUnique({
      where: { id: confirmationId },
    });

    if (!confirmation) {
      throw new AppError(400, 'INVALID_CONFIRMATION', 'Invalid confirmation ID. Call preview_order first.');
    }

    if (confirmation.userId !== userId) {
      throw new AppError(403, 'CONFIRMATION_OWNERSHIP_DENIED', 'This confirmation ID does not belong to you.');
    }

    if (confirmation.status === 'CONSUMED') {
      throw new AppError(409, 'CONFIRMATION_ALREADY_USED', 'This confirmation ID has already been used.');
    }

    if (confirmation.status === 'INVALIDATED') {
      throw new AppError(
        409,
        'CONFIRMATION_INVALIDATED',
        'This confirmation ID was invalidated because your cart changed. Call preview_order again.'
      );
    }

    if (confirmation.status !== 'ACTIVE' || confirmation.expiresAt.getTime() < Date.now()) {
      await tx.orderConfirmation.update({
        where: { id: confirmation.id },
        data: { status: 'EXPIRED' },
      });
      throw new AppError(400, 'CONFIRMATION_EXPIRED', 'This confirmation ID has expired. Call preview_order again.');
    }

    if (confirmation.requiresReauth && !input.reauth_approved) {
      throw new AppError(
        403,
        'REAUTH_REQUIRED_ABOVE_2000',
        `Order total ₹${confirmation.totalAmount} exceeds ₹${config.reauthThresholdInr}. Explicit renewed authorization is required.`
      );
    }

    // Fetch current cart and verify snapshot matches exactly
    const cartItems = await tx.cartItem.findMany({
      where: { userId },
      include: { dish: true, restaurant: true },
      orderBy: { createdAt: 'asc' },
    });

    if (cartItems.length === 0) {
      throw new AppError(400, 'EMPTY_CART', 'Your cart is empty. Preview a new order first.');
    }

    const restaurant = cartItems[0].restaurant;
    if (!restaurant.isOpen) {
      throw new AppError(
        400,
        'RESTAURANT_CLOSED',
        `Restaurant "${restaurant.name}" (${restaurant.id}) is closed and cannot accept orders.`
      );
    }

    // Revalidate every dish in cart
    let subtotal = 0;
    const canonicalItems: Array<{ dishId: string; quantity: number; unitPrice: number }> = [];
    for (const ci of cartItems) {
      if (ci.restaurantId !== confirmation.restaurantId) {
        throw new AppError(409, 'CART_CHANGED', 'Your cart changed after preview. Call preview_order again.');
      }
      const safety = checkDishSafety(ci.dish, profile);
      if (!safety.allowed) {
        throw new AppError(400, safety.code ?? 'SAFETY_VIOLATION', safety.reason ?? 'Safety check failed.');
      }
      subtotal += ci.dish.price * ci.quantity;
      canonicalItems.push({ dishId: ci.dishId, quantity: ci.quantity, unitPrice: ci.dish.price });
    }

    const currentHash = computeCartSnapshotHash(userId, restaurant.id, canonicalItems);
    if (currentHash !== confirmation.cartSnapshotHash) {
      await tx.orderConfirmation.update({
        where: { id: confirmation.id },
        data: { status: 'INVALIDATED' },
      });
      throw new AppError(
        409,
        'CART_MODIFIED_AFTER_PREVIEW',
        'Your cart or item prices changed after preview_order. Please call preview_order again.'
      );
    }

    // Atomic conditional consume prevents race-condition double placement
    const consumed = await tx.orderConfirmation.updateMany({
      where: { id: confirmation.id, userId, status: 'ACTIVE' },
      data: {
        status: 'CONSUMED',
        consumedAt: new Date(),
        reauthApproved: Boolean(input.reauth_approved),
      },
    });
    if (consumed.count !== 1) {
      throw new AppError(409, 'CONFIRMATION_ALREADY_USED', 'Confirmation ID was already consumed concurrently.');
    }

    const totals = calculateTotals(subtotal);
    const createdOrder = await tx.order.create({
      data: {
        userId,
        restaurantId: restaurant.id,
        confirmationId: confirmation.id,
        status: 'PLACED',
        itemsJson: confirmation.cartSnapshotJson,
        subtotal: totals.subtotal,
        deliveryFee: totals.deliveryFee,
        taxes: totals.taxes,
        totalAmount: totals.totalAmount,
        etaMinutes: confirmation.etaMinutes,
        deliveryAddress,
        events: {
          create: {
            status: 'PLACED',
            message: `Order placed with ${restaurant.name}. Waiting for restaurant acceptance.`,
          },
        },
      },
      include: { restaurant: true, events: { orderBy: { createdAt: 'asc' } } },
    });

    await tx.cartItem.deleteMany({ where: { userId } });
    return createdOrder;
  });

  const formatted = formatOrder(order);
  emitOrderUpdate(userId, formatted);
  return formatted;
}

export function formatOrder(order: {
  id: string;
  userId: string;
  restaurantId: string;
  confirmationId: string;
  status: string;
  itemsJson: string;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  totalAmount: number;
  etaMinutes: number;
  deliveryAddress: string;
  placedAt: Date;
  updatedAt: Date;
  restaurant?: { id: string; name: string; city: string; cuisine: string };
  events?: Array<{ id: string; status: string; message: string; createdAt: Date }>;
}) {
  let items: unknown[] = [];
  try {
    items = JSON.parse(order.itemsJson);
  } catch {
    items = [];
  }
  return {
    order_id: order.id,
    status: order.status,
    restaurant: order.restaurant
      ? {
          id: order.restaurant.id,
          name: order.restaurant.name,
          city: order.restaurant.city,
          cuisine: order.restaurant.cuisine,
        }
      : { id: order.restaurantId },
    items,
    subtotal: order.subtotal,
    delivery_fee: order.deliveryFee,
    taxes: order.taxes,
    total_amount: order.totalAmount,
    eta_minutes: order.etaMinutes,
    delivery_address: order.deliveryAddress,
    can_cancel: CANCELLABLE_STATUSES.has(order.status),
    placed_at: order.placedAt.toISOString(),
    updated_at: order.updatedAt.toISOString(),
    events: (order.events ?? []).map((e) => ({
      status: e.status,
      message: e.message,
      timestamp: e.createdAt.toISOString(),
    })),
  };
}

// ---------- TOOL 7: track_order ----------
export async function trackOrder(userId: string, orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { restaurant: true, events: { orderBy: { createdAt: 'asc' } } },
  });
  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', `Order "${orderId}" not found.`);
  }
  if (order.userId !== userId) {
    throw new AppError(403, 'ORDER_ACCESS_DENIED', 'You do not have permission to access this order.');
  }
  return formatOrder(order);
}

// ---------- TOOL 8: cancel_order ----------
export async function cancelOrder(userId: string, orderId: string, reason?: string) {
  const updated = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', `Order "${orderId}" not found.`);
    }
    if (order.userId !== userId) {
      throw new AppError(403, 'ORDER_ACCESS_DENIED', 'You do not have permission to cancel this order.');
    }
    if (order.status === 'CANCELLED') {
      throw new AppError(409, 'ALREADY_CANCELLED', 'This order is already cancelled.');
    }
    if (!CANCELLABLE_STATUSES.has(order.status)) {
      throw new AppError(
        400,
        'CANNOT_CANCEL',
        `Order cannot be cancelled once it is in "${order.status}" status.`
      );
    }

    return tx.order.update({
      where: { id: orderId },
      data: {
        status: 'CANCELLED',
        events: {
          create: {
            status: 'CANCELLED',
            message: reason ? `Order cancelled by user: ${reason}` : 'Order cancelled by user.',
          },
        },
      },
      include: { restaurant: true, events: { orderBy: { createdAt: 'asc' } } },
    });
  });

  const formatted = formatOrder(updated);
  emitOrderUpdate(userId, formatted);
  return formatted;
}

export async function listUserOrders(userId: string) {
  const orders = await prisma.order.findMany({
    where: { userId },
    include: { restaurant: true, events: { orderBy: { createdAt: 'asc' } } },
    orderBy: { placedAt: 'desc' },
    take: 50,
  });
  return orders.map(formatOrder);
}

export async function invalidateUserConfirmations(userId: string) {
  await invalidateActiveConfirmations(userId);
}

