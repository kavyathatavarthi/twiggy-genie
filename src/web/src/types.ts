export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: string;
  diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergens: string[];
  city: string;
  budget: number;
}

export interface ToolTrace {
  id: string;
  tool: string;
  inputSummary: string;
  resultSummary: string;
  success: boolean;
  durationMs: number;
  error?: string;
}

export interface DishCard {
  id: string;
  restaurant_id: string;
  restaurant_name?: string;
  name: string;
  price: number;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  safe_for_user?: boolean;
  safety_reason?: string;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  data_warning?: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km?: number | null;
  eta_minutes: number;
  safe_dish_count?: number;
  min_safe_dish_price?: number;
}

export interface CartItem {
  dish_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
}

export interface CartState {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    rating: number;
  } | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total_amount: number;
  eta_minutes: number;
  requires_reauth_above_2000?: boolean;
  warnings: string[];
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  restaurant: { id: string; name: string; city: string; cuisine: string };
  items: Array<{ dish_id: string; name: string; quantity: number; unit_price: number; line_total: number }>;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total_amount: number;
  eta_minutes: number;
  delivery_address: string;
  requires_reauth_above_2000: boolean;
  warnings: string[];
}

export interface OrderRecord {
  order_id: string;
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
  restaurant: { id: string; name?: string; city?: string; cuisine?: string };
  items: Array<{ dishId?: string; name: string; quantity: number; unitPrice?: number; lineTotal: number }>;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total_amount: number;
  eta_minutes: number;
  delivery_address: string;
  can_cancel: boolean;
  placed_at: string;
  updated_at: string;
  events: Array<{ status: string; message: string; timestamp: string }>;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  traces?: ToolTrace[];
  action?: string;
  recommendedDishes?: DishCard[];
  createdAt?: string;
}

export interface WeatherRecommendation {
  weather: {
    city: string;
    temperatureC: number;
    condition: string;
    category: 'rainy' | 'hot' | 'cool' | 'pleasant';
    source: 'open-meteo-live' | 'seasonal-fallback';
    fetchedAt: string;
  };
  headline: string;
  reason: string;
  preferredCuisines: string[];
  appliedDiet: string;
  appliedAllergens: string[];
  dishes: Array<DishCard & { cuisine: string }>;
}

export interface GroupOrder {
  id: string;
  share_code: string;
  share_url: string;
  host_user_id: string;
  title: string;
  status: string;
  restaurant: { id: string; name?: string; city?: string; cuisine?: string; is_open?: boolean };
  items: Array<{
    id: string;
    dish_id: string;
    dish_name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
    added_by_user_id: string;
    added_by_name: string;
  }>;
  participants: string[];
  item_count: number;
  subtotal: number;
  created_at: string;
}

