import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import {
  addGroupOrderItem,
  createGroupOrder,
  getGroupOrderByCode,
  listMyGroupOrders,
  loadGroupOrderToHostCart,
  removeGroupOrderItem,
} from '../services/groupOrderService.js';

export const groupOrderRouter = Router();

groupOrderRouter.use(requireAuth);

groupOrderRouter.get('/', async (req, res, next) => {
  try {
    const groups = await listMyGroupOrders(req.user!.id);
    res.json({ group_orders: groups });
  } catch (err) {
    next(err);
  }
});

groupOrderRouter.post('/', async (req, res, next) => {
  try {
    const input = z
      .object({
        restaurant_id: z.string().min(1).max(40),
        title: z.string().max(100).optional(),
      })
      .parse(req.body);
    const group = await createGroupOrder(req.user!.id, input);
    res.status(201).json(group);
  } catch (err) {
    next(err);
  }
});

groupOrderRouter.get('/:shareCode', async (req, res, next) => {
  try {
    const group = await getGroupOrderByCode(req.params.shareCode);
    res.json(group);
  } catch (err) {
    next(err);
  }
});

groupOrderRouter.post('/:shareCode/items', async (req, res, next) => {
  try {
    const input = z
      .object({
        dish_id: z.string().min(1).max(40),
        quantity: z.number().int().min(1).max(20).optional().default(1),
      })
      .parse(req.body);
    const group = await addGroupOrderItem(
      req.user!.id,
      req.user!.name,
      req.params.shareCode,
      input
    );
    res.status(201).json(group);
  } catch (err) {
    next(err);
  }
});

groupOrderRouter.delete('/:shareCode/items/:itemId', async (req, res, next) => {
  try {
    const group = await removeGroupOrderItem(
      req.user!.id,
      req.params.shareCode,
      req.params.itemId
    );
    res.json(group);
  } catch (err) {
    next(err);
  }
});

groupOrderRouter.post('/:shareCode/load-to-cart', async (req, res, next) => {
  try {
    const cart = await loadGroupOrderToHostCart(req.user!.id, req.params.shareCode);
    res.json(cart);
  } catch (err) {
    next(err);
  }
});
