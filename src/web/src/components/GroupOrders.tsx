import React, { useEffect, useState } from 'react';
import { Copy, Plus, ShoppingBag, Trash2, Users } from 'lucide-react';
import { api } from '../api';
import type { CartState, DishCard, GroupOrder, Restaurant, UserProfile } from '../types';

interface Props {
  user: UserProfile;
  onCartChange: (cart: CartState) => void;
}

export const GroupOrders: React.FC<Props> = ({ user, onCartChange }) => {
  const [groups, setGroups] = useState<GroupOrder[]>([]);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [selectedRestId, setSelectedRestId] = useState('');
  const [title, setTitle] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [activeGroup, setActiveGroup] = useState<GroupOrder | null>(null);
  const [menu, setMenu] = useState<DishCard[]>([]);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const loadList = async () => {
    const [gRes, rRes] = await Promise.all([
      api.listGroupOrders(),
      api.searchRestaurants({ city: user.city, limit: 20 }),
    ]);
    setGroups(gRes.group_orders);
    setRestaurants(rRes.restaurants);
    if (!selectedRestId && rRes.restaurants[0]) {
      setSelectedRestId(rRes.restaurants[0].id);
    }
  };

  useEffect(() => {
    loadList().catch(() => {});
  }, [user.city]);

  const openGroup = async (g: GroupOrder) => {
    setActiveGroup(g);
    setError('');
    const m = await api.getMenu(g.restaurant.id);
    setMenu(m.dishes);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRestId) return;
    setError('');
    try {
      const created = await api.createGroupOrder(selectedRestId, title || undefined);
      setTitle('');
      await loadList();
      await openGroup(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create group order');
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setError('');
    try {
      const g = await api.getGroupOrder(joinCode.trim());
      setJoinCode('');
      await openGroup(g);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Group order not found');
    }
  };

  const handleAddDish = async (dishId: string) => {
    if (!activeGroup) return;
    setError('');
    try {
      const updated = await api.addGroupOrderItem(activeGroup.share_code, dishId, 1);
      setActiveGroup(updated);
      setMsg('Added to group order!');
      setTimeout(() => setMsg(''), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Blocked by safety rules');
    }
  };

  const handleRemove = async (itemId: string) => {
    if (!activeGroup) return;
    setError('');
    try {
      const updated = await api.removeGroupOrderItem(activeGroup.share_code, itemId);
      setActiveGroup(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove item');
    }
  };

  const handleLoadToCart = async () => {
    if (!activeGroup) return;
    setError('');
    try {
      const cart = await api.loadGroupOrderToCart(activeGroup.share_code);
      onCartChange(cart);
      setMsg('Group items loaded into your cart! Preview & confirm from the Cart panel.');
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Only host can load to checkout');
    }
  };

  const copyShareCode = (code: string) => {
    const url = `${window.location.origin}/?group=${code}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setMsg(`Copied share link (${code})`);
    setTimeout(() => setMsg(''), 2500);
  };

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-stone-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-brand-500" /> Group Orders
          </h2>
          <p className="text-xs text-stone-500">
            Create a shareable code so friends can add safe dishes from the same restaurant. Only the host checks out.
          </p>
        </div>
        {msg && <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">{msg}</span>}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
      )}

      {!activeGroup ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <form onSubmit={handleCreate} className="p-5 rounded-2xl bg-white border border-stone-200 space-y-3 shadow-sm">
            <h3 className="font-bold text-sm text-stone-900">Start a new group order</h3>
            <select
              value={selectedRestId}
              onChange={(e) => setSelectedRestId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-stone-200 text-sm bg-white"
            >
              {restaurants.map((r) => (
                <option key={r.id} value={r.id}>{r.name} ({r.cuisine})</option>
              ))}
            </select>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Optional title (e.g. Friday Team Lunch)"
              className="w-full px-3 py-2.5 rounded-xl border border-stone-200 text-sm"
            />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold">
              Create & Get Share Code
            </button>
          </form>

          <form onSubmit={handleJoin} className="p-5 rounded-2xl bg-white border border-stone-200 space-y-3 shadow-sm">
            <h3 className="font-bold text-sm text-stone-900">Join with share code</h3>
            <input
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Enter 8-character code (e.g. A1B2C3D4)"
              className="w-full px-3 py-2.5 rounded-xl border border-stone-200 text-sm font-mono uppercase"
            />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-sm font-semibold">
              Join Group Order
            </button>

            {groups.length > 0 && (
              <div className="pt-3 border-t border-stone-100 space-y-1.5">
                <p className="text-[11px] font-semibold text-stone-500">Your recent group orders</p>
                {groups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => openGroup(g)}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-stone-50 hover:bg-stone-100 text-xs transition"
                  >
                    <span className="font-semibold text-stone-800 truncate">{g.title}</span>
                    <span className="font-mono text-stone-500">{g.share_code}</span>
                  </button>
                ))}
              </div>
            )}
          </form>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white border border-stone-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <button onClick={() => setActiveGroup(null)} className="text-xs text-brand-600 font-semibold hover:underline mb-1">
                ← All group orders
              </button>
              <h3 className="font-bold text-stone-900">{activeGroup.title}</h3>
              <p className="text-xs text-stone-500">
                {activeGroup.restaurant.name} • Code: <code className="font-mono font-bold text-stone-800">{activeGroup.share_code}</code> • Subtotal ₹{activeGroup.subtotal}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => copyShareCode(activeGroup.share_code)}
                className="px-3 py-2 rounded-xl border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50 flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" /> Share Link
              </button>
              {activeGroup.host_user_id === user.id && activeGroup.items.length > 0 && (
                <button
                  onClick={handleLoadToCart}
                  className="px-3.5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <ShoppingBag className="w-3.5 h-3.5" /> Load to My Cart
                </button>
              )}
            </div>
          </div>

          {activeGroup.items.length > 0 && (
            <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-2">
              <p className="text-xs font-bold text-stone-700">Group items ({activeGroup.item_count})</p>
              {activeGroup.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between text-xs bg-white px-3 py-2 rounded-xl border border-stone-200">
                  <div>
                    <span className="font-semibold text-stone-900">{item.quantity}× {item.dish_name}</span>
                    <span className="text-stone-500 ml-2">added by {item.added_by_name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold">₹{item.line_total}</span>
                    {(item.added_by_user_id === user.id || activeGroup.host_user_id === user.id) && (
                      <button onClick={() => handleRemove(item.id)} className="text-stone-400 hover:text-red-500">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {menu.filter((d) => d.safe_for_user).map((d) => (
              <div key={d.id} className="p-3 rounded-xl bg-white border border-stone-200 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-stone-900">{d.name}</p>
                  <p className="text-[11px] text-stone-500">{d.veg_type.toUpperCase()} • spice {d.spice_level}/5</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-stone-800">₹{d.price}</span>
                  <button
                    onClick={() => handleAddDish(d.id)}
                    className="px-2.5 py-1 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold flex items-center gap-0.5"
                  >
                    <Plus className="w-3 h-3" /> Add
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
