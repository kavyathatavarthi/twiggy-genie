import React, { useEffect, useRef, useState } from 'react';
import {
  Flame,
  LogOut,
  MessageSquare,
  Package,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
} from 'lucide-react';
import { api, clearToken, getToken } from './api';
import type { CartState, ChatMessage, OrderRecord, ToolTrace, UserProfile } from './types';
import { AuthModal } from './components/AuthModal';
import { CartPanel } from './components/CartPanel';
import { ToolTraceCard } from './components/ToolTraceCard';
import { RestaurantExplorer } from './components/RestaurantExplorer';
import { OrderTracking } from './components/OrderTracking';
import { ProfileSettings } from './components/ProfileSettings';

type Tab = 'chat' | 'explore' | 'orders' | 'profile';

const QUICK_PROMPTS = [
  'Order something spicy under 300 in 30 minutes',
  'Show me a light Jain lunch',
  'Order from Spice House 7, whatever they recommend',
  'Make it two',
  'Yes, confirm order',
];

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [tab, setTab] = useState<Tab>('chat');
  const [cart, setCart] = useState<CartState | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [liveStatus, setLiveStatus] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  const loadAll = async () => {
    try {
      const [profileRes, cartRes, ordersRes, histRes] = await Promise.all([
        api.getProfile(),
        api.getCart(),
        api.getOrders(),
        api.getChatHistory(),
      ]);
      setUser(profileRes.profile);
      setCart(cartRes);
      setOrders(ordersRes.orders);
      setMessages(histRes.messages);
    } catch {
      clearToken();
      setUser(null);
    } finally {
      setCheckingAuth(false);
    }
  };

  useEffect(() => {
    if (getToken()) {
      loadAll();
    } else {
      setCheckingAuth(false);
    }
  }, []);

  // Subscribe to SSE live order updates when authenticated (G3)
  useEffect(() => {
    if (!user) return;
    const token = getToken();
    if (!token) return;
    const es = new EventSource(`/api/orders/stream?token=${encodeURIComponent(token)}`);
    es.addEventListener('order_update', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as OrderRecord;
        setOrders((prev) => {
          const exists = prev.some((o) => o.order_id === updated.order_id);
          if (exists) return prev.map((o) => (o.order_id === updated.order_id ? updated : o));
          return [updated, ...prev];
        });
      } catch {
        // ignore
      }
    });
    return () => es.close();
  }, [user?.id]);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, liveStatus]);

  const sendMessage = async (textRaw?: string) => {
    const text = (textRaw ?? input).trim();
    if (!text || streaming) return;
    setInput('');
    setStreaming(true);
    setLiveStatus('Connecting to Twiggy Genie...');

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: text,
    };
    const assistantId = `a_${Date.now()}`;
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      traces: [],
    };
    setMessages((prev) => [...prev, userMsg, assistantMsg]);

    try {
      await api.streamChat(text, {
        onStatus: (s) => setLiveStatus(s),
        onTrace: (trace: ToolTrace) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, traces: [...(m.traces ?? []), trace] } : m
            )
          );
        },
        onToken: (tok) => {
          setLiveStatus('');
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + tok } : m))
          );
        },
        onDone: async () => {
          const [freshCart, freshOrders] = await Promise.all([api.getCart(), api.getOrders()]);
          setCart(freshCart);
          setOrders(freshOrders.orders);
        },
      });
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: err instanceof Error ? err.message : 'Something went wrong.' }
            : m
        )
      );
    } finally {
      setStreaming(false);
      setLiveStatus('');
    }
  };

  const handleLogout = () => {
    clearToken();
    setUser(null);
    setMessages([]);
    setCart(null);
    setOrders([]);
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#faf8f5] text-stone-500 text-sm">
        Loading Twiggy Genie...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthModal
        onSuccess={() => {
          loadAll();
        }}
      />
    );
  }

  const navItems: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
    { id: 'chat', label: 'Genie Chat', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'explore', label: 'Explore', icon: <Store className="w-4 h-4" /> },
    { id: 'orders', label: 'Orders', icon: <Package className="w-4 h-4" /> },
    { id: 'profile', label: 'Preferences', icon: <Settings className="w-4 h-4" /> },
  ];

  return (
    <div className="h-screen flex flex-col lg:flex-row bg-[#faf8f5] overflow-hidden">
      {/* Left Sidebar */}
      <nav className="w-full lg:w-60 bg-white border-b lg:border-b-0 lg:border-r border-stone-200 flex lg:flex-col justify-between shrink-0">
        <div>
          <div className="px-5 py-4 flex items-center gap-2.5 border-b border-stone-100">
            <div className="p-2 rounded-xl bg-brand-500 text-white shadow-sm">
              <Flame className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-extrabold text-stone-900 leading-tight">Twiggy Genie</h1>
              <p className="text-[10px] font-semibold text-brand-600 uppercase tracking-wider">MCP Powered</p>
            </div>
          </div>

          <div className="flex lg:flex-col gap-1 p-2 lg:p-3 overflow-x-auto">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition whitespace-nowrap ${
                  tab === item.id
                    ? 'bg-brand-50 text-brand-600'
                    : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                {item.icon}
                {item.label}
                {item.id === 'orders' && orders.some((o) => !['DELIVERED', 'CANCELLED'].includes(o.status)) && (
                  <span className="ml-auto w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="hidden lg:block p-4 border-t border-stone-100 space-y-3">
          <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-stone-800">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              {user.name}
            </div>
            <p className="text-stone-500">
              {user.city} • {user.diet.toUpperCase()} • ₹{user.budget}
            </p>
            {user.allergens.length > 0 && (
              <p className="text-red-600 font-medium">No: {user.allergens.join(', ')}</p>
            )}
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-stone-500 hover:text-red-600 hover:bg-red-50 transition"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </nav>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {tab === 'chat' && (
          <>
            <header className="px-6 py-3.5 bg-white border-b border-stone-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-brand-500" />
                <span className="font-bold text-sm text-stone-900">Genie Assistant</span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium">
                  Guardrails Active
                </span>
              </div>
              {messages.length > 0 && (
                <button
                  onClick={async () => {
                    await api.clearChatHistory();
                    setMessages([]);
                  }}
                  className="text-xs text-stone-400 hover:text-stone-700 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Clear chat
                </button>
              )}
            </header>

            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4">
              {messages.length === 0 && (
                <div className="max-w-xl mx-auto text-center py-10 space-y-4">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-brand-500 to-brand-600 text-white flex items-center justify-center shadow-lg shadow-brand-500/20">
                    <Sparkles className="w-7 h-7" />
                  </div>
                  <h2 className="text-2xl font-extrabold text-stone-900">What are you craving today?</h2>
                  <p className="text-sm text-stone-500">
                    I check allergens, dietary rules, delivery ETAs, and budget before suggesting anything—and I never place an order without your explicit confirmation.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2 pt-2">
                    {QUICK_PROMPTS.map((q) => (
                      <button
                        key={q}
                        onClick={() => sendMessage(q)}
                        className="px-3.5 py-2 rounded-full bg-white border border-stone-200 hover:border-brand-300 text-xs font-medium text-stone-700 shadow-sm transition"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-brand-500 text-white rounded-br-sm shadow-sm'
                        : 'bg-white border border-stone-200 text-stone-800 rounded-bl-sm shadow-sm'
                    }`}
                  >
                    {m.role === 'assistant' && m.traces && m.traces.length > 0 && (
                      <ToolTraceCard traces={m.traces} />
                    )}
                    <div className="whitespace-pre-wrap">{m.content}</div>
                  </div>
                </div>
              ))}

              {liveStatus && (
                <div className="flex items-center gap-2 text-xs text-stone-500 px-2">
                  <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse" />
                  {liveStatus}
                </div>
              )}
              <div ref={scrollRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="p-4 bg-white border-t border-stone-200 flex items-center gap-2.5 shrink-0"
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask Genie… e.g. 'Spicy veg dish under ₹300 in 30 mins'"
                className="flex-1 px-4 py-3 rounded-xl border border-stone-200 bg-stone-50 text-sm focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-400"
              />
              <button
                type="submit"
                disabled={streaming || !input.trim()}
                className="p-3 rounded-xl bg-brand-500 hover:bg-brand-600 text-white shadow-md shadow-brand-500/20 transition disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </>
        )}

        {tab === 'explore' && (
          <div className="flex-1 overflow-y-auto">
            <RestaurantExplorer user={user} onCartChange={setCart} />
          </div>
        )}

        {tab === 'orders' && (
          <div className="flex-1 overflow-y-auto">
            <OrderTracking
              orders={orders}
              onCancel={async (id) => {
                const updated = await api.cancelOrder(id);
                setOrders((prev) => prev.map((o) => (o.order_id === id ? updated : o)));
              }}
            />
          </div>
        )}

        {tab === 'profile' && (
          <div className="flex-1 overflow-y-auto">
            <ProfileSettings user={user} onUpdated={setUser} />
          </div>
        )}
      </main>

      {/* Right Cart Panel */}
      <CartPanel
        cart={cart}
        onCartChange={setCart}
        onOrderPlaced={(order) => {
          setOrders((prev) => [order, ...prev]);
          setTab('orders');
        }}
      />
    </div>
  );
}

