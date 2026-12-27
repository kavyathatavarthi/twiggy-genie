import { z } from 'zod';
import { VALID_DIETS } from './normalize.js';

export const signupSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  password: z.string().min(6).max(128),
  diet: z.enum(VALID_DIETS).optional().default('nonveg'),
  allergens: z.array(z.string()).optional().default([]),
  city: z.string().min(1).max(60).optional().default('Bengaluru'),
  budget: z.number().int().positive().max(100000).optional().default(500),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const evalTokenSchema = z.object({
  diet: z.enum(VALID_DIETS).default('nonveg'),
  allergens: z.array(z.string()).default([]),
  city: z.string().min(1).max(60).default('Bengaluru'),
  budget: z.number().finite().positive().max(100000).default(500),
});

export const updateProfileSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  diet: z.enum(VALID_DIETS).optional(),
  allergens: z.array(z.string()).optional(),
  city: z.string().min(1).max(60).optional(),
  budget: z.number().int().positive().max(100000).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

export const addressSchema = z.object({
  label: z.string().min(1).max(40).default('Home'),
  street: z.string().min(3).max(200),
  city: z.string().min(1).max(60),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  isDefault: z.boolean().optional().default(false),
});

export const searchRestaurantsInputSchema = z.object({
  query: z.string().max(120).optional(),
  city: z.string().max(60).optional(),
  cuisine: z.string().max(60).optional(),
  diet: z.enum(VALID_DIETS).optional(),
  max_budget: z.number().positive().max(100000).optional(),
  min_rating: z.number().min(0).max(5).optional(),
  max_eta_minutes: z.number().positive().max(180).optional(),
  include_closed: z.boolean().optional().default(false),
  limit: z.number().int().min(1).max(50).optional().default(10),
});

export const getMenuInputSchema = z.object({
  restaurant_id: z.string().min(1).max(40),
  query: z.string().max(100).optional(),
  max_price: z.number().positive().max(100000).optional(),
  min_spice: z.number().int().min(0).max(5).optional(),
  max_spice: z.number().int().min(0).max(5).optional(),
  diet_filter: z.boolean().optional().default(false),
});

export const addToCartInputSchema = z.object({
  restaurant_id: z.string().min(1).max(40).optional(),
  dish_id: z.string().min(1).max(40),
  quantity: z.number().int().min(1).max(50).default(1),
  replace_cart: z.boolean().optional().default(false),
});

export const placeOrderInputSchema = z.object({
  confirmation_id: z.string().min(1).max(200),
  reauth_approved: z.boolean().optional().default(false),
});

export const trackOrderInputSchema = z.object({
  order_id: z.string().min(1).max(80),
});

export const cancelOrderInputSchema = z.object({
  order_id: z.string().min(1).max(80),
  reason: z.string().max(200).optional(),
});

