import { EventEmitter } from 'events';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { formatOrder, ORDER_TRANSITIONS } from './commerceService.js';

export const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(200);

const NEXT_STAGE: Record<string, { status: string; message: string }> = {
  PLACED: {
    status: 'ACCEPTED',
    message: 'Restaurant accepted your order and queued it for preparation.',
  },
  ACCEPTED: {
    status: 'PREPARING',
    message: 'Chef is preparing your fresh meal.',
  },
  PREPARING: {
    status: 'OUT_FOR_DELIVERY',
    message: 'Delivery partner picked up your order and is on the way!',
  },
  OUT_FOR_DELIVERY: {
    status: 'DELIVERED',
    message: 'Order delivered. Enjoy your meal!',
  },
};

export function emitOrderUpdate(userId: string, order: unknown) {
  orderEvents.emit(`user:${userId}`, order);
}

let simulatorTimer: NodeJS.Timeout | null = null;

export async function advanceOrderStatesOnce(): Promise<number> {
  const activeOrders = await prisma.order.findMany({
    where: {
      status: { in: ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'] },
    },
    take: 50,
  });

  let updatedCount = 0;
  for (const order of activeOrders) {
    const next = NEXT_STAGE[order.status];
    if (!next) continue;
    const allowed = ORDER_TRANSITIONS[order.status] ?? [];
    if (!allowed.includes(next.status)) continue;

    // Wait at least one interval since last update
    const elapsed = Date.now() - order.updatedAt.getTime();
    if (elapsed < config.orderSimIntervalMs) continue;

    const updated = await prisma.order.update({
      where: { id: order.id },
      data: {
        status: next.status,
        events: {
          create: {
            status: next.status,
            message: next.message,
          },
        },
      },
      include: { restaurant: true, events: { orderBy: { createdAt: 'asc' } } },
    });

    emitOrderUpdate(order.userId, formatOrder(updated));
    updatedCount++;
  }

  return updatedCount;
}

export function startOrderSimulator() {
  if (simulatorTimer || config.nodeEnv === 'test') return;
  const interval = Math.max(3000, config.orderSimIntervalMs);
  simulatorTimer = setInterval(() => {
    advanceOrderStatesOnce().catch(() => {
      // Ignore transient errors in background tick
    });
  }, interval);
  simulatorTimer.unref();
}

export function stopOrderSimulator() {
  if (simulatorTimer) {
    clearInterval(simulatorTimer);
    simulatorTimer = null;
  }
}

