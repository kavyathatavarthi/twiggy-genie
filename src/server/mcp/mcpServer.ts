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

function toToolSuccess<T extends Record<string, unknown>>(payload: T) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
    structuredContent: payload,
  };
}

function toToolError(err: unknown) {
  const code = err instanceof AppError ? err.code : 'TOOL_ERROR';
  const message = err instanceof Error ? err.message : 'Tool execution failed.';
  return {
    isError: true as const,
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

// Reusable typed Zod output schemas for MCP clients (Cursor, Claude Desktop, MCP Inspector)
const cartOutputShape = {
  restaurant: z
    .object({
      id: z.string(),
      name: z.string(),
      city: z.string(),
      cuisine: z.string(),
      is_open: z.boolean(),
      rating: z.number(),
    })
    .nullable(),
  items: z.array(
    z.object({
      dish_id: z.string(),
      name: z.string(),
      quantity: z.number(),
      unit_price: z.number(),
      line_total: z.number(),
      veg_type: z.string(),
      jain_friendly: z.boolean(),
      spice_level: z.number(),
      allergens: z.array(z.string()),
      prep_minutes: z.number(),
      is_available: z.boolean(),
    })
  ),
  item_count: z.number(),
  subtotal: z.number(),
  delivery_fee: z.number(),
  taxes: z.number(),
  total_amount: z.number(),
  eta_minutes: z.number(),
  distance_km: z.number().nullable().optional(),
  requires_reauth_above_2000: z.boolean().optional(),
  warnings: z.array(z.string()),
};

const orderOutputShape = {
  order_id: z.string(),
  status: z.string(),
  restaurant: z.object({
    id: z.string(),
    name: z.string().optional(),
    city: z.string().optional(),
    cuisine: z.string().optional(),
  }),
  items: z.array(z.unknown()),
  subtotal: z.number(),
  delivery_fee: z.number(),
  taxes: z.number(),
  total_amount: z.number(),
  eta_minutes: z.number(),
  delivery_address: z.string(),
  can_cancel: z.boolean(),
  placed_at: z.string(),
  updated_at: z.string(),
  events: z.array(
    z.object({
      status: z.string(),
      message: z.string(),
      timestamp: z.string(),
    })
  ),
};

/**
 * Creates a user-scoped MCP Server instance exposing EXACTLY the 8 required Twiggy Genie tools
 * with typed inputSchema, typed outputSchema, and structuredContent responses.
 * Every tool derives the acting user strictly from the verified Bearer token (`userId`).
 */
export function createTwiggyMcpServer(userId: string): McpServer {
  const server = new McpServer({
    name: 'twiggy-genie',
    version: '1.0.0',
  });

  // 1. search_restaurants
  server.registerTool(
    'search_restaurants',
    {
      title: 'Search Restaurants',
      description:
        'Search open restaurants matching city, cuisine, dietary needs, allergens, budget, rating, and ETA. Unsafe dishes are filtered automatically using the authenticated user profile.',
      inputSchema: {
        query: z.string().max(120).optional().describe('Search keyword for restaurant, cuisine, or dish name'),
        city: z.string().max(60).optional().describe('City name (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune)'),
        cuisine: z.string().max(60).optional().describe('Cuisine type'),
        diet: z.enum(VALID_DIETS).optional().describe('Optional stricter diet filter'),
        max_budget: z.number().positive().max(100000).optional().describe('Maximum dish price in INR'),
        min_rating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating'),
        max_eta_minutes: z.number().positive().max(180).optional().describe('Maximum delivery ETA in minutes'),
        include_closed: z.boolean().optional().describe('Include closed restaurants (default false)'),
        limit: z.number().int().min(1).max(50).optional().describe('Max restaurants to return (default 10)'),
      },
      outputSchema: {
        city: z.string(),
        applied_diet: z.string(),
        applied_allergens: z.array(z.string()),
        total_found: z.number(),
        restaurants: z.array(
          z.object({
            id: z.string(),
            name: z.string(),
            city: z.string(),
            cuisine: z.string(),
            description: z.string(),
            data_warning: z.string().optional(),
            rating: z.number(),
            open_hours: z.string(),
            is_open: z.boolean(),
            price_band: z.number(),
            distance_km: z.number().nullable(),
            eta_minutes: z.number(),
            avg_eta_minutes: z.number(),
            safe_dish_count: z.number(),
            min_safe_dish_price: z.number(),
          })
        ),
      },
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
  server.registerTool(
    'get_menu',
    {
      title: 'Get Restaurant Menu',
      description:
        'Retrieve structured menu dishes for a restaurant, including price, veg_type, jain_friendly, spice_level, allergens, prep_minutes, ETA, and user safety flags.',
      inputSchema: {
        restaurant_id: z.string().min(1).max(40).describe('Restaurant ID (e.g. R001)'),
        query: z.string().max(100).optional().describe('Filter dishes by name'),
        max_price: z.number().positive().max(100000).optional().describe('Maximum dish price in INR'),
        min_spice: z.number().int().min(0).max(5).optional().describe('Minimum spice level (0-5)'),
        max_spice: z.number().int().min(0).max(5).optional().describe('Maximum spice level (0-5)'),
        diet_filter: z.boolean().optional().describe('Return only dishes safe for the authenticated user'),
      },
      outputSchema: {
        restaurant: z.object({
          id: z.string(),
          name: z.string(),
          city: z.string(),
          cuisine: z.string(),
          description: z.string(),
          data_warning: z.string().optional(),
          rating: z.number(),
          open_hours: z.string(),
          is_open: z.boolean(),
          price_band: z.number(),
        }),
        applied_diet: z.string(),
        applied_allergens: z.array(z.string()),
        total_dishes: z.number(),
        dishes: z.array(
          z.object({
            id: z.string(),
            restaurant_id: z.string(),
            name: z.string(),
            price: z.number(),
            veg_type: z.string(),
            jain_friendly: z.boolean(),
            spice_level: z.number(),
            allergens: z.array(z.string()),
            prep_minutes: z.number(),
            eta_minutes: z.number(),
            rating: z.number(),
            is_available: z.boolean(),
            safe_for_user: z.boolean(),
            safety_reason: z.string().optional(),
          })
        ),
      },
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
  server.registerTool(
    'add_to_cart',
    {
      title: 'Add Item to Cart',
      description:
        'Add a dish to the authenticated user cart after verifying restaurant status, availability, dietary rules, and allergens. Always uses server-side pricing and invalidates prior confirmations.',
      inputSchema: {
        dish_id: z.string().min(1).max(40).describe('Dish ID (e.g. D0001)'),
        restaurant_id: z.string().min(1).max(40).optional().describe('Optional restaurant ID verification'),
        quantity: z.number().int().min(1).max(50).default(1).describe('Quantity to add (1-50)'),
        replace_cart: z.boolean().optional().describe('Clear existing items from a different restaurant'),
      },
      outputSchema: cartOutputShape,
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
  server.registerTool(
    'view_cart',
    {
      title: 'View Cart',
      description:
        'View the authenticated user cart with items, server-calculated prices, subtotal, delivery fee, taxes, total amount, ETA, and guardrail warnings.',
      inputSchema: {},
      outputSchema: cartOutputShape,
    },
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
  server.registerTool(
    'preview_order',
    {
      title: 'Preview Order',
      description:
        'Revalidate the cart and generate a single-use, time-limited cryptographic confirmation_id bound to the exact cart snapshot and total. Must be called before place_order.',
      inputSchema: {},
      outputSchema: {
        confirmation_id: z.string(),
        expires_at: z.string(),
        restaurant: z.object({
          id: z.string(),
          name: z.string(),
          city: z.string(),
          cuisine: z.string(),
        }),
        items: z.array(
          z.object({
            dish_id: z.string(),
            name: z.string(),
            quantity: z.number(),
            unit_price: z.number(),
            line_total: z.number(),
          })
        ),
        subtotal: z.number(),
        delivery_fee: z.number(),
        taxes: z.number(),
        total_amount: z.number(),
        eta_minutes: z.number(),
        delivery_address: z.string(),
        requires_reauth_above_2000: z.boolean(),
        warnings: z.array(z.string()),
        next_step: z.string(),
      },
    },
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
  server.registerTool(
    'place_order',
    {
      title: 'Place Order',
      description:
        'Place an order atomically using a valid, unused, unexpired confirmation_id returned by preview_order. Revalidates restaurant status, availability, diet, allergens, snapshot hash, and ₹2,000 reauthorization.',
      inputSchema: {
        confirmation_id: z.string().min(1).max(200).describe('Single-use confirmation_id returned by preview_order'),
        reauth_approved: z.boolean().optional().describe('Required true when order total exceeds ₹2,000 and user explicitly re-authorized'),
      },
      outputSchema: orderOutputShape,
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
  server.registerTool(
    'track_order',
    {
      title: 'Track Order',
      description: 'Track status and timeline events of an order belonging to the authenticated user.',
      inputSchema: {
        order_id: z.string().min(1).max(80).describe('Order ID to track'),
      },
      outputSchema: orderOutputShape,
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
  server.registerTool(
    'cancel_order',
    {
      title: 'Cancel Order',
      description: 'Cancel an order belonging to the authenticated user if it is still in PLACED or ACCEPTED status.',
      inputSchema: {
        order_id: z.string().min(1).max(80).describe('Order ID to cancel'),
        reason: z.string().max(200).optional().describe('Optional cancellation reason'),
      },
      outputSchema: orderOutputShape,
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
