import React, { useState } from 'react';
import { AlertTriangle, Clock, Minus, Plus, ShieldCheck, ShoppingBag, Trash2 } from 'lucide-react';
import { api } from '../api';
import type { CartState, OrderPreview, OrderRecord } from '../types';

interface Props {
  cart: CartState | null;
  onCartChange: (cart: CartState) => void;
  onOrderPlaced: (order: OrderRecord) => void;
}

export const CartPanel: React.FC<Props> = ({ cart, onCartChange, onOrderPlaced }) => {
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [reauthChecked, setReauthChecked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleQty = async (dishId: string, qty: number) => {
    setError('');
    setPreview(null);
    setReauthChecked(false);
    try {
      const updated = await api.updateCartQty(dishId, qty);
      onCartChange(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update cart');
    }
  };

  const handleClear = async () => {
    setError('');
    setPreview(null);
    const updated = await api.clearCart();
    onCartChange(updated);
  };

  const handlePreview = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await api.previewOrder();
      setPreview(res);
      setReauthChecked(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to preview order');
    } finally {
      setLoading(false);
    }
  };

  const handlePlace = async () => {
    if (!preview) return;
    setError('');
    setLoading(true);
    try {
      const order = await api.placeOrder(
        preview.confirmation_id,
        preview.requires_reauth_above_2000 && reauthChecked
      );
      setPreview(null);
      setReauthChecked(false);
      onOrderPlaced(order);
      const freshCart = await api.getCart();
      onCartChange(freshCart);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <aside className="w-full lg:w-80 bg-white border-l border-stone-200 flex flex-col h-full shrink-0">
      <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShoppingBag className="w-5 h-5 text-brand-500" />
          <h2 className="font-bold text-stone-900">Your Cart</h2>
          {cart && cart.item_count > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 text-xs font-bold">
              {cart.item_count}
            </span>
          )}
        </div>
        {cart && cart.items.length > 0 && (
          <button
            onClick={handleClear}
            className="text-xs text-stone-400 hover:text-red-500 flex items-center gap-1 transition"
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {!cart || cart.items.length === 0 ? (
          <div className="text-center py-12 text-stone-400">
            <ShoppingBag className="w-10 h-10 mx-auto mb-2 opacity-30" />
            <p className="text-sm font-medium text-stone-500">Your cart is empty</p>
            <p className="text-xs mt-1">Ask Genie for a recommendation or explore restaurants.</p>
          </div>
        ) : (
          <>
            {cart.restaurant && (
              <div className="p-3 rounded-2xl bg-brand-50 border border-brand-100">
                <p className="font-bold text-stone-900 text-sm">{cart.restaurant.name}</p>
                <div className="flex items-center gap-2 text-xs text-stone-600 mt-0.5">
                  <span>{cart.restaurant.cuisine}</span>
                  <span>•</span>
                  <span className="flex items-center gap-0.5">
                    <Clock className="w-3 h-3" /> ~{cart.eta_minutes} min
                  </span>
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              {cart.items.map((item) => (
                <div key={item.dish_id} className="p-3 rounded-xl border border-stone-200 bg-white">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-stone-900">{item.name}</p>
                      <div className="flex flex-wrap items-center gap-1 mt-1">
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            item.veg_type === 'veg'
                              ? 'bg-emerald-50 text-emerald-700'
                              : item.veg_type === 'egg'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {item.veg_type.toUpperCase()}
                        </span>
                        {item.jain_friendly && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-lime-50 text-lime-700">
                            JAIN
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-sm font-bold text-stone-900">₹{item.line_total}</p>
                  </div>

                  <div className="flex items-center justify-between mt-2.5">
                    <span className="text-xs text-stone-500">₹{item.unit_price} each</span>
                    <div className="flex items-center gap-2 bg-stone-100 rounded-lg p-0.5">
                      <button
                        onClick={() => handleQty(item.dish_id, item.quantity - 1)}
                        className="p-1 hover:bg-white rounded-md transition"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-xs font-bold w-5 text-center">{item.quantity}</span>
                      <button
                        onClick={() => handleQty(item.dish_id, item.quantity + 1)}
                        className="p-1 hover:bg-white rounded-md transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {cart.warnings.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 space-y-1">
                {cart.warnings.map((w, idx) => (
                  <p key={idx} className="flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </p>
                ))}
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 text-xs space-y-1.5">
              <div className="flex justify-between text-stone-600">
                <span>Subtotal</span>
                <span>₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>Delivery Fee</span>
                <span>₹{cart.delivery_fee}</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>Taxes (5%)</span>
                <span>₹{cart.taxes}</span>
              </div>
              <div className="border-t border-stone-200 pt-1.5 flex justify-between font-bold text-sm text-stone-900">
                <span>Total</span>
                <span>₹{cart.total_amount}</span>
              </div>
            </div>
          </>
        )}

        {error && (
          <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
        )}
      </div>

      {cart && cart.items.length > 0 && (
        <div className="p-4 border-t border-stone-200 bg-stone-50/70 space-y-2.5">
          {!preview ? (
            <button
              onClick={handlePreview}
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-sm font-semibold transition flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4" />
              {loading ? 'Verifying...' : 'Preview & Confirm Order'}
            </button>
          ) : (
            <div className="space-y-2.5">
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800">
                <p className="font-bold">Confirmation ID ready</p>
                <code className="text-[10px] break-all">{preview.confirmation_id}</code>
              </div>

              {preview.requires_reauth_above_2000 && (
                <label className="flex items-start gap-2 text-xs text-amber-900 bg-amber-50 p-2.5 rounded-xl border border-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reauthChecked}
                    onChange={(e) => setReauthChecked(e.target.checked)}
                    className="mt-0.5 accent-brand-500"
                  />
                  <span>I explicitly authorize this order total of ₹{preview.total_amount} (above ₹2,000 threshold).</span>
                </label>
              )}

              <button
                onClick={handlePlace}
                disabled={loading || (preview.requires_reauth_above_2000 && !reauthChecked)}
                className="w-full py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-bold shadow-md shadow-brand-500/20 transition disabled:opacity-50"
              >
                {loading ? 'Placing Order...' : `Place Order • ₹${preview.total_amount}`}
              </button>
            </div>
          )}
        </div>
      )}
    </aside>
  );
};

