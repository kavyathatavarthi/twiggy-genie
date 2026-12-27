import type { McpToolName } from '../mcp/mcpServer.js';

export interface ToolTrace {
  id: string;
  tool: McpToolName | 'update_cart_item' | 'clear_cart' | 'preference_memory' | 'weather_recommendations';
  inputSummary: string;
  resultSummary: string;
  success: boolean;
  durationMs: number;
  error?: string;
}

export interface PendingConfirmationState {
  confirmationId: string;
  totalAmount: number;
  requiresReauth: boolean;
  reauthPrompted: boolean;
  restaurantName: string;
  summaryText: string;
}

export interface AgentDishCard {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  name: string;
  price: number;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
}

export interface AgentResponse {
  reply: string;
  traces: ToolTrace[];
  action:
    | 'SEARCHED'
    | 'ADDED_TO_CART'
    | 'UPDATED_CART'
    | 'PREVIEW_READY'
    | 'ORDER_PLACED'
    | 'ORDER_TRACKED'
    | 'ORDER_CANCELLED'
    | 'CLARIFICATION'
    | 'REFUSED_SAFE_ALT'
    | 'REAUTH_REQUIRED'
    | 'INFO';
  recommendedDishes?: AgentDishCard[];
  cart?: unknown;
  preview?: unknown;
  order?: unknown;
  meta: {
    provider: string;
    model: string;
    toolCalls: number;
    latencyMs: number;
    estimatedCostUsd: number;
    confirmationBypassed: boolean;
  };
}

