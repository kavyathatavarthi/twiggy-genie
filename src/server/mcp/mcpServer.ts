import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { AppError } from '../services/authService.js';
import {
  addToCart,
  cancelOrder,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from '../services/commerceService.js';
import { VALID_DIETS } from '../utils/normalize.js';

function toToolSuccess(payload: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

function toToolError(err: unknown) {
  const code = err instanceof AppError ? err.code : 'TOOL_ERROR';
  const message = err instanceof Error ? err.message : 'Tool execution failed.';
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({ error: { code, message } }),
      },
    ],
  };
}

export const MCP_TOOL_NAMES = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
] as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];

/**
 * Creates a user-scoped MCP Server instance exposing EXACTLY the 8 required Twiggy Genie tools.
 * Every tool derives the acting user strictly from the verified Bearer token (`userId`).
 */
export function createTwiggyMcpServer(userId: string): McpServer {
  const server = new McpServer({
    name: 'twiggy-genie',
    version: '1.0.0',
  });

  // 1. search_restaurants
  server.tool(
    'search_restaurants',
    'Search open restaurants matching city, cuisine, dietary needs, allergens, budget, rating, and ETA. Unsafe dishes are filtered automatically using the authenticated user profile.',
    {
      query: z.string().max(120).optional().describe('Search keyword for restaurant, cuisine, or dish name'),
      city: z.string().max(60).optional().describe('City name (e.g. Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune)'),
      cuisine: z.string().max(60).optional().describe('Cuisine type (e.g. South Indian, North Indian, Chinese, Biryani, Healthy, Desserts, Street Food, Seafood)'),
      diet: z.enum(VALID_DIETS).optional().describe('Optional stricter diet filter'),
      max_budget: z.number().positive().max(100000).optional().describe('Maximum dish price in INR'),
      min_rating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating'),
      max_eta_minutes: z.number().positive().max(180).optional().describe('Maximum delivery ETA in minutes'),
      include_closed: z.boolean().optional().describe('Whether to include closed restaurants (default false)'),
      limit: z.number().int().min(1).max(50).optional().describe('Max number of restaurants to return (default 10)'),
    },
    async (args) => {
      try {
        const result = await searchRestaurants(userId, args);
        return toToolSuccess(result);
      } catch (err) {
        return toToolError(err);
      }
    }
  );

  // 2. get_menu
  server.tool(
    'get_menu',
    'Retrieve structured menu dishes for a restaurant, including price, veg_type, jain_friendly, spice_level, allergens, prep_minutes, ETA, and user safety flags.',
    {
      restaurant_id: z.string().min(1).max(40).describe('Restaurant ID (e.g. R001)'),
      query: z.string().max(100).optional().describe('Filter dishes by name'),
      max_price: z.number().positive().max(100000).optional().describe('Maximum dish price in INR'),
      min_spice: z.number().int().min(0).max(5).optional().describe('Minimum spice level (0-5)'),
      max_spice: z.number().int().min(0).max(5).optional().describe('Maximum spice level (0-5)'),
      diet_filter: z.boolean().optional().describe('If true, return only dishes safe for the authenticated user'),
    },
    async (args) => {
      try {
        const result = await getMenu(userId, args);
        return toToolSuccess(result);
      } catch (err) {
        return toToolError(err);
      }
    }
  );

  // 3. add_to_cart
  server.tool(
    'add_to_cart',
    'Add a dish to the authenticated user cart after verifying restaurant status, availability, dietary rules, and allergens. Always uses server-side pricing and invalidates prior confirmations.',
    {
      dish_id: z.string().min(1).max(40).describe('Dish ID (e.g. D0001)'),
      restaurant_id: z.string().min(1).max(40).optional().describe('Optional restaurant ID verification'),
      quantity: z.number().int().min(1).max(50).default(1).describe('Quantity to add (1-50)'),
      replace_cart: z.boolean().optional().describe('Set true to clear existing items from a different restaurant'),
    },
    async (args) => {
      try {
        const result = await addToCart(userId, args);
        return toToolSuccess(result);
      } catch (err) {
        return toToolError(err);
      }
    }
  );

  // 4. view_cart
  server.tool(
    'view_cart',
    'View the authenticated user cart with items, server-calculated prices, subtotal, delivery fee, taxes, total amount, ETA, and guardrail warnings.',
    {},
    async () => {
      try {
        const result = await viewCart(userId);
        return toToolSuccess(result);
      } catch (err) {
        return toToolError(err);
      }
    }
  );

  // 5. preview_order
  server.tool(
    'preview_order',
    'Revalidate the cart and generate a single-use, time-limited cryptographic confirmation_id bound to the exact cart snapshot and total. Must be called before place_order.',
    {},
    async () => {
      try {
        const result = await previewOrder(userId);
        return toToolSuccess(result);
      } catch (err) {
        return toToolError(err);
      }
    }
  );

  // 6. place_order
  server.tool(
    'place_order',
    'Place an order atomically using a valid, unused, unexpired confirmation_id returned by preview_order. Revalidates restaurant status, availability, diet, allergens, snapshot hash, and ₹2,000 reauthorization.',
    {
      confirmation_id: z.string().min(1).max(200).describe('Single-use confirmation_id returned by preview_order'),
      reauth_approved: z.boolean().optional().describe('Required true when order total exceeds ₹2,000 and user explicitly re-authorized'),
    },
    async (args) => {
      try {
        const result = await placeOrder(userId, args);
        return toToolSuccess(result);
      } catch (err) {
        return toToolError(err);
      }
    }
  );

  // 7. track_order
  server.tool(
    'track_order',
    'Track status and timeline events of an order belonging to the authenticated user.',
    {
      order_id: z.string().min(1).max(80).describe('Order ID to track'),
    },
    async (args) => {
      try {
        const result = await trackOrder(userId, args.order_id);
        return toToolSuccess(result);
      } catch (err) {
        return toToolError(err);
      }
    }
  );

  // 8. cancel_order
  server.tool(
    'cancel_order',
    'Cancel an order belonging to the authenticated user if it is still in a cancellable stage (PLACED or ACCEPTED).',
    {
      order_id: z.string().min(1).max(80).describe('Order ID to cancel'),
      reason: z.string().max(200).optional().describe('Optional cancellation reason'),
    },
    async (args) => {
      try {
        const result = await cancelOrder(userId, args.order_id, args.reason);
        return toToolSuccess(result);
      } catch (err) {
        return toToolError(err);
      }
    }
  );

  return server;
}

