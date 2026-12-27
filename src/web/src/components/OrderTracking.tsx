import React from 'react';
import { CheckCircle2, Clock, Package, XCircle } from 'lucide-react';
import type { OrderRecord } from '../types';

const STAGES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

interface Props {
  orders: OrderRecord[];
  onCancel: (orderId: string) => void;
}

export const OrderTracking: React.FC<Props> = ({ orders, onCancel }) => {
  if (orders.length === 0) {
    return (
      <div className="p-12 text-center text-stone-400">
        <Package className="w-12 h-12 mx-auto mb-3 opacity-30" />
        <p className="font-semibold text-stone-600">No orders yet</p>
        <p className="text-sm mt-1">Once you place an order, live status updates appear here automatically.</p>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-stone-900">Your Orders</h2>
          <p className="text-xs text-stone-500">Live updates streamed via SSE as your order progresses.</p>
        </div>
        <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          Live Tracking
        </span>
      </div>

      {orders.map((order) => {
        const currentIdx = STAGES.indexOf(order.status);
        const isCancelled = order.status === 'CANCELLED';
        return (
          <div key={order.order_id} className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-bold text-stone-900">{order.restaurant.name || order.restaurant.id}</h3>
                <p className="text-xs text-stone-500 font-mono mt-0.5">{order.order_id}</p>
              </div>
              <div className="text-right">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                    isCancelled
                      ? 'bg-red-50 text-red-700'
                      : order.status === 'DELIVERED'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-brand-50 text-brand-700'
                  }`}
                >
                  {isCancelled ? <XCircle className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                  {order.status.replace(/_/g, ' ')}
                </span>
                <p className="text-sm font-bold text-stone-900 mt-1">₹{order.total_amount}</p>
              </div>
            </div>

            {!isCancelled && (
              <div className="flex items-center gap-1">
                {STAGES.map((stage, idx) => (
                  <React.Fragment key={stage}>
                    <div className="flex flex-col items-center flex-1">
                      <div
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold transition ${
                          idx <= currentIdx ? 'bg-brand-500 text-white' : 'bg-stone-100 text-stone-400'
                        }`}
                      >
                        {idx < currentIdx ? <CheckCircle2 className="w-3.5 h-3.5" /> : idx + 1}
                      </div>
                      <span className="text-[10px] text-stone-500 mt-1 text-center hidden sm:block">
                        {stage.replace(/_/g, ' ')}
                      </span>
                    </div>
                    {idx < STAGES.length - 1 && (
                      <div className={`h-0.5 flex-1 -mt-4 ${idx < currentIdx ? 'bg-brand-500' : 'bg-stone-200'}`} />
                    )}
                  </React.Fragment>
                ))}
              </div>
            )}

            <div className="text-xs text-stone-600 bg-stone-50 rounded-xl p-3 space-y-1">
              {order.items.map((item, idx) => (
                <div key={idx} className="flex justify-between">
                  <span>{item.quantity}× {item.name}</span>
                  <span className="font-medium">₹{item.lineTotal}</span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between text-xs text-stone-500">
              <span>ETA ~{order.eta_minutes} mins • {order.delivery_address}</span>
              {order.can_cancel && (
                <button
                  onClick={() => onCancel(order.order_id)}
                  className="px-3 py-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 font-semibold transition"
                >
                  Cancel Order
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

