import crypto from 'crypto';
import { prisma } from '../db.js';
import { AppError } from './authService.js';
import { buildUserSafetyProfile, checkDishSafety } from './guardrails.js';
import { addToCart, clearCart } from './commerceService.js';

function generateShareCode(): string {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

export async function formatGroupOrder(groupOrderId: string) {
  const group = await prisma.groupOrder.findUnique({
    where: { id: groupOrderId },
    include: { items: { orderBy: { createdAt: 'asc' } } },
  });
  if (!group) throw new AppError(404, 'GROUP_ORDER_NOT_FOUND', 'Group order not found.');

  const restaurant = await prisma.restaurant.findUnique({ where: { id: group.restaurantId } });
  const subtotal = group.items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
  const participants = Array.from(new Set(group.items.map((i) => i.addedByName)));

  return {
    id: group.id,
    share_code: group.shareCode,
    share_url: `/group/${group.shareCode}`,
    host_user_id: group.hostUserId,
    title: group.title,
    status: group.status,
    restaurant: restaurant
      ? {
          id: restaurant.id,
          name: restaurant.name,
          city: restaurant.city,
          cuisine: restaurant.cuisine,
          is_open: restaurant.isOpen,
        }
      : { id: group.restaurantId },
    items: group.items.map((i) => ({
      id: i.id,
      dish_id: i.dishId,
      dish_name: i.dishName,
      quantity: i.quantity,
      unit_price: i.unitPrice,
      line_total: i.unitPrice * i.quantity,
      added_by_user_id: i.addedByUserId,
      added_by_name: i.addedByName,
    })),
    participants,
    item_count: group.items.reduce((s, i) => s + i.quantity, 0),
    subtotal,
    created_at: group.createdAt.toISOString(),
  };
}

export async function createGroupOrder(
  hostUserId: string,
  input: { restaurant_id: string; title?: string }
) {
  const restaurant = await prisma.restaurant.findUnique({ where: { id: input.restaurant_id } });
  if (!restaurant) {
    throw new AppError(404, 'RESTAURANT_NOT_FOUND', `Restaurant "${input.restaurant_id}" not found.`);
  }
  if (!restaurant.isOpen) {
    throw new AppError(400, 'RESTAURANT_CLOSED', `Restaurant "${restaurant.name}" is closed and cannot start a group order.`);
  }

  const created = await prisma.groupOrder.create({
    data: {
      shareCode: generateShareCode(),
      hostUserId,
      restaurantId: restaurant.id,
      title: input.title?.trim() || `${restaurant.name} Group Order`,
      status: 'OPEN',
    },
  });

  return formatGroupOrder(created.id);
}

export async function getGroupOrderByCode(shareCode: string) {
  const group = await prisma.groupOrder.findUnique({
    where: { shareCode: shareCode.trim().toUpperCase() },
  });
  if (!group) {
    throw new AppError(404, 'GROUP_ORDER_NOT_FOUND', `Group order "${shareCode}" not found.`);
  }
  return formatGroupOrder(group.id);
}

export async function addGroupOrderItem(
  userId: string,
  userName: string,
  shareCode: string,
  input: { dish_id: string; quantity?: number }
) {
  const quantity = input.quantity ?? 1;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
    throw new AppError(400, 'INVALID_QUANTITY', 'Quantity must be between 1 and 20.');
  }

  const group = await prisma.groupOrder.findUnique({
    where: { shareCode: shareCode.trim().toUpperCase() },
  });
  if (!group) throw new AppError(404, 'GROUP_ORDER_NOT_FOUND', `Group order "${shareCode}" not found.`);
  if (group.status !== 'OPEN') {
    throw new AppError(409, 'GROUP_ORDER_CLOSED', 'This group order is no longer accepting new items.');
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  const profile = buildUserSafetyProfile(user);

  const dish = await prisma.dish.findUnique({
    where: { id: input.dish_id },
    include: { restaurant: true },
  });
  if (!dish) throw new AppError(404, 'DISH_NOT_FOUND', `Dish "${input.dish_id}" not found.`);
  if (dish.restaurantId !== group.restaurantId) {
    throw new AppError(400, 'RESTAURANT_DISH_MISMATCH', 'All items in a group order must come from the same restaurant.');
  }
  if (!dish.restaurant.isOpen) {
    throw new AppError(400, 'RESTAURANT_CLOSED', `Restaurant "${dish.restaurant.name}" is closed.`);
  }

  const safety = checkDishSafety(dish, profile);
  if (!safety.allowed) {
    throw new AppError(400, safety.code ?? 'SAFETY_VIOLATION', safety.reason ?? 'Dish violates your safety profile.');
  }

  await prisma.groupOrderItem.create({
    data: {
      groupOrderId: group.id,
      addedByUserId: userId,
      addedByName: userName,
      dishId: dish.id,
      dishName: dish.name,
      quantity,
      unitPrice: dish.price,
    },
  });

  return formatGroupOrder(group.id);
}

export async function removeGroupOrderItem(userId: string, shareCode: string, itemId: string) {
  const group = await prisma.groupOrder.findUnique({
    where: { shareCode: shareCode.trim().toUpperCase() },
  });
  if (!group) throw new AppError(404, 'GROUP_ORDER_NOT_FOUND', 'Group order not found.');

  const item = await prisma.groupOrderItem.findUnique({ where: { id: itemId } });
  if (!item || item.groupOrderId !== group.id) {
    throw new AppError(404, 'ITEM_NOT_FOUND', 'Group order item not found.');
  }

  // Only item owner or group host may remove an item
  if (item.addedByUserId !== userId && group.hostUserId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'Only the host or the person who added this item can remove it.');
  }

  await prisma.groupOrderItem.delete({ where: { id: itemId } });
  return formatGroupOrder(group.id);
}

export async function loadGroupOrderToHostCart(hostUserId: string, shareCode: string) {
  const group = await prisma.groupOrder.findUnique({
    where: { shareCode: shareCode.trim().toUpperCase() },
    include: { items: true },
  });
  if (!group) throw new AppError(404, 'GROUP_ORDER_NOT_FOUND', 'Group order not found.');
  if (group.hostUserId !== hostUserId) {
    throw new AppError(403, 'HOST_ONLY', 'Only the group order host can load items into checkout.');
  }
  if (group.items.length === 0) {
    throw new AppError(400, 'EMPTY_GROUP_ORDER', 'Group order has no items yet.');
  }

  await clearCart(hostUserId);
  let cart;
  for (const item of group.items) {
    cart = await addToCart(hostUserId, {
      restaurant_id: group.restaurantId,
      dish_id: item.dishId,
      quantity: item.quantity,
      replace_cart: true,
    });
  }

  await prisma.groupOrder.update({
    where: { id: group.id },
    data: { status: 'LOADED' },
  });

  return cart;
}

export async function listMyGroupOrders(userId: string) {
  const groups = await prisma.groupOrder.findMany({
    where: {
      OR: [
        { hostUserId: userId },
        { items: { some: { addedByUserId: userId } } },
      ],
    },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  return Promise.all(groups.map((g) => formatGroupOrder(g.id)));
}
