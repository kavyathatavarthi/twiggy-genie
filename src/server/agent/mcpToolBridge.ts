import crypto from 'crypto';
import {
  addToCart,
  cancelOrder,
  clearCart,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  updateCartItemQuantity,
  viewCart,
} from '../services/commerceService.js';
import { getUserPreferenceMemory } from '../services/preferenceMemory.js';
import { getWeatherRecommendations } from '../services/weatherService.js';
import type { ToolTrace } from './types.js';

/**
 * Shared MCP Tool Bridge used by the Genie AI agent.
 * Executes the exact same user-scoped commerce/guardrail logic as the /mcp server
 * and records clean, non-sensitive tool execution traces.
 */
export class McpToolBridge {
  public traces: ToolTrace[] = [];

  constructor(private readonly userId: string) {}

  private async run<T>(
    tool: ToolTrace['tool'],
    inputSummary: string,
    fn: () => Promise<T>,
    summarize: (res: T) => string
  ): Promise<T> {
    const started = Date.now();
    try {
      const result = await fn();
      this.traces.push({
        id: crypto.randomBytes(4).toString('hex'),
        tool,
        inputSummary,
        resultSummary: summarize(result),
        success: true,
        durationMs: Date.now() - started,
      });
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Tool failed';
      this.traces.push({
        id: crypto.randomBytes(4).toString('hex'),
        tool,
        inputSummary,
        resultSummary: `Blocked / Failed: ${message}`,
        success: false,
        durationMs: Date.now() - started,
        error: message,
      });
      throw err;
    }
  }

  searchRestaurants(args: Parameters<typeof searchRestaurants>[1]) {
    const parts: string[] = [];
    if (args.city) parts.push(`city=${args.city}`);
    if (args.cuisine) parts.push(`cuisine=${args.cuisine}`);
    if (args.query) parts.push(`query="${args.query}"`);
    if (args.max_budget) parts.push(`max=₹${args.max_budget}`);
    if (args.max_eta_minutes) parts.push(`eta<=${args.max_eta_minutes}m`);
    return this.run(
      'search_restaurants',
      parts.join(', ') || 'all open restaurants',
      () => searchRestaurants(this.userId, args),
      (res) => `Found ${res.total_found} safe restaurant(s)`
    );
  }

  getMenu(args: Parameters<typeof getMenu>[1]) {
    const parts = [`restaurant=${args.restaurant_id}`];
    if (args.query) parts.push(`query="${args.query}"`);
    if (args.max_price) parts.push(`max=₹${args.max_price}`);
    if (args.min_spice != null) parts.push(`spice>=${args.min_spice}`);
    if (args.max_spice != null) parts.push(`spice<=${args.max_spice}`);
    return this.run(
      'get_menu',
      parts.join(', '),
      () => getMenu(this.userId, args),
      (res) => `${res.dishes.length} dish(es) from ${res.restaurant.name}`
    );
  }

  addToCart(args: Parameters<typeof addToCart>[1]) {
    return this.run(
      'add_to_cart',
      `dish=${args.dish_id}, qty=${args.quantity ?? 1}`,
      () => addToCart(this.userId, args),
      (res) => `Cart updated: ${res.item_count} item(s), total ₹${res.total_amount}`
    );
  }

  updateCartQuantity(dishId: string, quantity: number) {
    return this.run(
      'update_cart_item',
      `dish=${dishId}, qty=${quantity}`,
      () => updateCartItemQuantity(this.userId, dishId, quantity),
      (res) => `Updated cart: ${res.item_count} item(s), total ₹${res.total_amount}`
    );
  }

  clearCart() {
    return this.run(
      'clear_cart',
      'clear all items',
      () => clearCart(this.userId),
      () => 'Cart cleared'
    );
  }

  viewCart() {
    return this.run(
      'view_cart',
      'read cart',
      () => viewCart(this.userId),
      (res) =>
        res.item_count === 0
          ? 'Cart is empty'
          : `${res.item_count} item(s) from ${res.restaurant?.name}, total ₹${res.total_amount}`
    );
  }

  previewOrder() {
    return this.run(
      'preview_order',
      'revalidate cart & issue confirmation_id',
      () => previewOrder(this.userId),
      (res) =>
        `Confirmation ready (₹${res.total_amount}${res.requires_reauth_above_2000 ? ', >₹2000 reauth required' : ''})`
    );
  }

  placeOrder(confirmationId: string, reauthApproved = false) {
    return this.run(
      'place_order',
      `confirmation_id=${confirmationId.slice(0, 10)}..., reauth=${reauthApproved}`,
      () => placeOrder(this.userId, { confirmation_id: confirmationId, reauth_approved: reauthApproved }),
      (res) => `Order ${res.order_id} placed (${res.status}) — ₹${res.total_amount}`
    );
  }

  trackOrder(orderId: string) {
    return this.run(
      'track_order',
      `order_id=${orderId}`,
      () => trackOrder(this.userId, orderId),
      (res) => `Order ${res.order_id} is ${res.status}`
    );
  }

  cancelOrder(orderId: string, reason?: string) {
    return this.run(
      'cancel_order',
      `order_id=${orderId}`,
      () => cancelOrder(this.userId, orderId, reason),
      (res) => `Order ${res.order_id} cancelled`
    );
  }

  getPreferenceMemory() {
    return this.run(
      'preference_memory',
      'load past order preferences',
      () => getUserPreferenceMemory(this.userId),
      (res) => `${res.totalOrders} past order(s) found`
    );
  }

  getWeatherRecommendations(args: Parameters<typeof getWeatherRecommendations>[1] = {}) {
    return this.run(
      'weather_recommendations',
      `city=${args.city ?? 'user default'}${args.overrideCategory ? `, condition=${args.overrideCategory}` : ''}`,
      () => getWeatherRecommendations(this.userId, args),
      (res) => `${res.weather.condition} (${res.weather.temperatureC}°C) — ${res.dishes.length} safe pick(s)`
    );
  }
}

