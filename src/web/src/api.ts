import type { CartState, OrderPreview, OrderRecord, Restaurant, UserProfile, DishCard, ChatMessage, ToolTrace, WeatherRecommendation, GroupOrder } from './types';

const TOKEN_KEY = 'twiggy_genie_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  signup: (payload: { email: string; name: string; password: string; diet: string; allergens: string[]; city: string; budget: number }) =>
    apiFetch<{ token: string; user: UserProfile }>('/api/auth/signup', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload: { email: string; password: string }) =>
    apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  getProfile: () =>
    apiFetch<{ profile: UserProfile; memory: { recentRestaurants: Array<{ id: string; name: string; count: number }>; frequentDishes: Array<{ dishId: string; name: string; count: number }>; totalOrders: number } }>('/api/profile'),
  updateProfile: (payload: Partial<Pick<UserProfile, 'name' | 'diet' | 'allergens' | 'city' | 'budget'>>) =>
    apiFetch<{ profile: UserProfile }>('/api/profile', { method: 'PATCH', body: JSON.stringify(payload) }),
  searchRestaurants: (params: Record<string, string | number | undefined>) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    return apiFetch<{ restaurants: Restaurant[]; total_found: number }>(`/api/restaurants?${qs.toString()}`);
  },
  getWeatherRecommendations: (city?: string, limit = 4) => {
    const qs = new URLSearchParams();
    if (city) qs.set('city', city);
    qs.set('limit', String(limit));
    return apiFetch<WeatherRecommendation>(`/api/recommendations/weather?${qs.toString()}`);
  },
  getMenu: (restaurantId: string) =>
    apiFetch<{ restaurant: Restaurant; dishes: DishCard[] }>(`/api/restaurants/${restaurantId}/menu`),
  getCart: () => apiFetch<CartState>('/api/cart'),
  addToCart: (dishId: string, quantity = 1, replaceCart = false) =>
    apiFetch<CartState>('/api/cart/items', { method: 'POST', body: JSON.stringify({ dish_id: dishId, quantity, replace_cart: replaceCart }) }),
  updateCartQty: (dishId: string, quantity: number) =>
    apiFetch<CartState>(`/api/cart/items/${dishId}`, { method: 'PATCH', body: JSON.stringify({ quantity }) }),
  clearCart: () => apiFetch<CartState>('/api/cart', { method: 'DELETE' }),
  previewOrder: () => apiFetch<OrderPreview>('/api/orders/preview', { method: 'POST' }),
  placeOrder: (confirmationId: string, reauthApproved = false) =>
    apiFetch<OrderRecord>('/api/orders', { method: 'POST', body: JSON.stringify({ confirmation_id: confirmationId, reauth_approved: reauthApproved }) }),
  getOrders: () => apiFetch<{ orders: OrderRecord[] }>('/api/orders'),
  cancelOrder: (orderId: string) =>
    apiFetch<OrderRecord>(`/api/orders/${orderId}/cancel`, { method: 'POST', body: JSON.stringify({ reason: 'Cancelled from app' }) }),
  getChatHistory: () => apiFetch<{ messages: ChatMessage[] }>('/api/agent/history'),
  clearChatHistory: () => apiFetch<{ cleared: boolean }>('/api/agent/history', { method: 'DELETE' }),
  listGroupOrders: () => apiFetch<{ group_orders: GroupOrder[] }>('/api/group-orders'),
  createGroupOrder: (restaurantId: string, title?: string) =>
    apiFetch<GroupOrder>('/api/group-orders', { method: 'POST', body: JSON.stringify({ restaurant_id: restaurantId, title }) }),
  getGroupOrder: (shareCode: string) => apiFetch<GroupOrder>(`/api/group-orders/${encodeURIComponent(shareCode)}`),
  addGroupOrderItem: (shareCode: string, dishId: string, quantity = 1) =>
    apiFetch<GroupOrder>(`/api/group-orders/${encodeURIComponent(shareCode)}/items`, { method: 'POST', body: JSON.stringify({ dish_id: dishId, quantity }) }),
  removeGroupOrderItem: (shareCode: string, itemId: string) =>
    apiFetch<GroupOrder>(`/api/group-orders/${encodeURIComponent(shareCode)}/items/${encodeURIComponent(itemId)}`, { method: 'DELETE' }),
  loadGroupOrderToCart: (shareCode: string) =>
    apiFetch<CartState>(`/api/group-orders/${encodeURIComponent(shareCode)}/load-to-cart`, { method: 'POST' }),
  async streamChat(
    message: string,
    callbacks: {
      onStatus?: (text: string) => void;
      onTrace?: (trace: ToolTrace) => void;
      onToken?: (text: string) => void;
      onDone?: (result: unknown) => void;
    }
  ) {
    const token = getToken();
    const res = await fetch('/api/agent/stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ message }),
    });
    if (!res.ok || !res.body) {
      throw new Error('Failed to stream response from Genie.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop() || '';
      for (const part of parts) {
        const lines = part.split('\n');
        let event = 'message';
        let dataStr = '';
        for (const line of lines) {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          if (line.startsWith('data:')) dataStr += line.slice(5).trim();
        }
        if (!dataStr) continue;
        try {
          const data = JSON.parse(dataStr);
          if (event === 'status') callbacks.onStatus?.(data.text);
          if (event === 'tool_trace') callbacks.onTrace?.(data);
          if (event === 'token') callbacks.onToken?.(data.text);
          if (event === 'done') callbacks.onDone?.(data);
        } catch {
          // ignore malformed SSE packet
        }
      }
    }
  },
};

