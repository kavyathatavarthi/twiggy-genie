import { prisma } from '../db.js';

export interface UserPreferencesSummary {
  recentRestaurants: Array<{ id: string; name: string; count: number }>;
  frequentDishes: Array<{ dishId: string; name: string; restaurantId: string; restaurantName: string; count: number }>;
  lastOrderId: string | null;
  totalOrders: number;
}

/**
 * Builds persistent preference memory strictly from the authenticated user's past orders.
 * Memory never overrides current explicit instructions, dietary restrictions, or allergens.
 */
export async function getUserPreferenceMemory(userId: string): Promise<UserPreferencesSummary> {
  const orders = await prisma.order.findMany({
    where: { userId, status: { not: 'CANCELLED' } },
    include: { restaurant: true },
    orderBy: { placedAt: 'desc' },
    take: 25,
  });

  const restCounts = new Map<string, { id: string; name: string; count: number }>();
  const dishCounts = new Map<
    string,
    { dishId: string; name: string; restaurantId: string; restaurantName: string; count: number }
  >();

  for (const order of orders) {
    const existingRest = restCounts.get(order.restaurantId);
    if (existingRest) {
      existingRest.count++;
    } else {
      restCounts.set(order.restaurantId, {
        id: order.restaurantId,
        name: order.restaurant.name,
        count: 1,
      });
    }

    try {
      const items = JSON.parse(order.itemsJson) as Array<{
        dishId?: string;
        name?: string;
        quantity?: number;
      }>;
      for (const item of items) {
        if (!item.dishId || !item.name) continue;
        const prev = dishCounts.get(item.dishId);
        const qty = item.quantity ?? 1;
        if (prev) {
          prev.count += qty;
        } else {
          dishCounts.set(item.dishId, {
            dishId: item.dishId,
            name: item.name,
            restaurantId: order.restaurantId,
            restaurantName: order.restaurant.name,
            count: qty,
          });
        }
      }
    } catch {
      // Skip malformed historical item snapshots
    }
  }

  return {
    recentRestaurants: Array.from(restCounts.values()).sort((a, b) => b.count - a.count).slice(0, 5),
    frequentDishes: Array.from(dishCounts.values()).sort((a, b) => b.count - a.count).slice(0, 5),
    lastOrderId: orders[0]?.id ?? null,
    totalOrders: orders.length,
  };
}

