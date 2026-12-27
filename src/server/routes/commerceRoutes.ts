import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  addToCart,
  cancelOrder,
  clearCart,
  getMenu,
  listUserOrders,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  updateCartItemQuantity,
  viewCart,
} from '../services/commerceService.js';
import { orderEvents } from '../services/orderSimulator.js';
import { getWeatherRecommendations } from '../services/weatherService.js';
import {
  addToCartInputSchema,
  placeOrderInputSchema,
} from '../utils/schemas.js';
import { z } from 'zod';

export const commerceRouter = Router();

commerceRouter.use(requireAuth);

commerceRouter.get('/recommendations/weather', async (req, res, next) => {
  try {
    const city = typeof req.query.city === 'string' ? req.query.city : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : 6;
    const result = await getWeatherRecommendations(req.user!.id, { city, limit });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/restaurants', async (req, res, next) => {
  try {
    const result = await searchRestaurants(req.user!.id, {
      query: typeof req.query.query === 'string' ? req.query.query : undefined,
      city: typeof req.query.city === 'string' ? req.query.city : undefined,
      cuisine: typeof req.query.cuisine === 'string' ? req.query.cuisine : undefined,
      min_rating: req.query.min_rating ? Number(req.query.min_rating) : undefined,
      max_budget: req.query.max_budget ? Number(req.query.max_budget) : undefined,
      max_eta_minutes: req.query.max_eta_minutes ? Number(req.query.max_eta_minutes) : undefined,
      include_closed: req.query.include_closed === 'true',
      limit: req.query.limit ? Number(req.query.limit) : 20,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/restaurants/:id/menu', async (req, res, next) => {
  try {
    const result = await getMenu(req.user!.id, {
      restaurant_id: req.params.id,
      query: typeof req.query.query === 'string' ? req.query.query : undefined,
      max_price: req.query.max_price ? Number(req.query.max_price) : undefined,
      min_spice: req.query.min_spice !== undefined ? Number(req.query.min_spice) : undefined,
      max_spice: req.query.max_spice !== undefined ? Number(req.query.max_spice) : undefined,
      diet_filter: req.query.diet_filter === 'true',
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/cart', async (req, res, next) => {
  try {
    const cart = await viewCart(req.user!.id);
    res.json(cart);
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/cart/items', async (req, res, next) => {
  try {
    const input = addToCartInputSchema.parse(req.body);
    const cart = await addToCart(req.user!.id, input);
    res.status(200).json(cart);
  } catch (err) {
    next(err);
  }
});

commerceRouter.patch('/cart/items/:dishId', async (req, res, next) => {
  try {
    const { quantity } = z.object({ quantity: z.number().int().min(0).max(50) }).parse(req.body);
    const cart = await updateCartItemQuantity(req.user!.id, req.params.dishId, quantity);
    res.json(cart);
  } catch (err) {
    next(err);
  }
});

commerceRouter.delete('/cart/items/:dishId', async (req, res, next) => {
  try {
    const cart = await updateCartItemQuantity(req.user!.id, req.params.dishId, 0);
    res.json(cart);
  } catch (err) {
    next(err);
  }
});

commerceRouter.delete('/cart', async (req, res, next) => {
  try {
    const cart = await clearCart(req.user!.id);
    res.json(cart);
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/orders/preview', async (req, res, next) => {
  try {
    const preview = await previewOrder(req.user!.id);
    res.json(preview);
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/orders', async (req, res, next) => {
  try {
    const input = placeOrderInputSchema.parse(req.body);
    const order = await placeOrder(req.user!.id, input);
    res.status(201).json(order);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/orders', async (req, res, next) => {
  try {
    const orders = await listUserOrders(req.user!.id);
    res.json({ orders });
  } catch (err) {
    next(err);
  }
});

// Live Order Tracking SSE Stream (strictly scoped to authenticated user)
commerceRouter.get('/orders/stream', (req, res) => {
  const userId = req.user!.id;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ status: 'ok' })}\n\n`);

  const onUpdate = (order: unknown) => {
    res.write(`event: order_update\ndata: ${JSON.stringify(order)}\n\n`);
  };

  const eventName = `user:${userId}`;
  orderEvents.on(eventName, onUpdate);

  const heartbeat = setInterval(() => {
    res.write(`event: ping\ndata: {}\n\n`);
  }, 20000);

  req.on('close', () => {
    clearInterval(heartbeat);
    orderEvents.off(eventName, onUpdate);
  });
});

commerceRouter.get('/orders/:id', async (req, res, next) => {
  try {
    const order = await trackOrder(req.user!.id, req.params.id);
    res.json(order);
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/orders/:id/cancel', async (req, res, next) => {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const order = await cancelOrder(req.user!.id, req.params.id, reason);
    res.json(order);
  } catch (err) {
    next(err);
  }
});

