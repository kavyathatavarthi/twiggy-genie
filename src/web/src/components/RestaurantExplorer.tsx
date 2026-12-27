import React, { useEffect, useState } from 'react';
import { Clock, CloudRain, Flame, Plus, Search, ShieldAlert, Snowflake, Star, Sun } from 'lucide-react';
import { api } from '../api';
import type { CartState, DishCard, Restaurant, UserProfile, WeatherRecommendation } from '../types';

interface Props {
  user: UserProfile;
  onCartChange: (cart: CartState) => void;
}

const CUISINES = ['', 'South Indian', 'North Indian', 'Chinese', 'Biryani', 'Healthy', 'Desserts', 'Street Food', 'Seafood'];

export const RestaurantExplorer: React.FC<Props> = ({ user, onCartChange }) => {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [weatherRec, setWeatherRec] = useState<WeatherRecommendation | null>(null);
  const [selected, setSelected] = useState<Restaurant | null>(null);
  const [dishes, setDishes] = useState<DishCard[]>([]);
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState('');

  const loadRestaurants = async () => {
    setLoading(true);
    try {
      const res = await api.searchRestaurants({ city: user.city, query, cuisine, limit: 30 });
      setRestaurants(res.restaurants);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRestaurants();
  }, [user.city, cuisine]);

  useEffect(() => {
    api.getWeatherRecommendations(user.city, 4)
      .then(setWeatherRec)
      .catch(() => setWeatherRec(null));
  }, [user.city, user.diet, user.allergens.join(',')]);

  const openMenu = async (r: Restaurant) => {
    setSelected(r);
    const res = await api.getMenu(r.id);
    setDishes(res.dishes);
  };

  const handleAdd = async (dishId: string) => {
    setToast('');
    try {
      const cart = await api.addToCart(dishId, 1, false);
      onCartChange(cart);
      setToast('Added to cart!');
      setTimeout(() => setToast(''), 2000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cannot add item';
      if (msg.includes('another restaurant')) {
        const cart = await api.addToCart(dishId, 1, true);
        onCartChange(cart);
        setToast('Replaced cart with new restaurant.');
        setTimeout(() => setToast(''), 2500);
      } else {
        setToast(msg);
      }
    }
  };

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-stone-900">Explore {user.city}</h2>
          <p className="text-xs text-stone-500">
            Showing open restaurants filtered for your <strong>{user.diet}</strong> diet
            {user.allergens.length ? ` (blocking ${user.allergens.join(', ')})` : ''}
          </p>
        </div>
        {toast && (
          <div className="px-3 py-1.5 rounded-full bg-stone-900 text-white text-xs font-medium">{toast}</div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadRestaurants()}
            placeholder="Search restaurants or dishes..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
          />
        </div>
        <select
          value={cuisine}
          onChange={(e) => setCuisine(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl border border-stone-200 bg-white text-sm"
        >
          {CUISINES.map((c) => (
            <option key={c} value={c}>{c || 'All Cuisines'}</option>
          ))}
        </select>
        <button
          onClick={loadRestaurants}
          className="px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold"
        >
          Search
        </button>
      </div>

      {!selected && weatherRec && weatherRec.dishes.length > 0 && (
        <div className="rounded-2xl bg-gradient-to-r from-amber-50 via-orange-50 to-brand-50 border border-orange-200/80 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-white shadow-sm text-brand-500">
                {weatherRec.weather.category === 'rainy' ? (
                  <CloudRain className="w-5 h-5" />
                ) : weatherRec.weather.category === 'cool' ? (
                  <Snowflake className="w-5 h-5" />
                ) : (
                  <Sun className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3 className="font-bold text-sm text-stone-900">{weatherRec.headline}</h3>
                <p className="text-xs text-stone-600">{weatherRec.reason}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-semibold bg-white/90 px-3 py-1.5 rounded-full border border-orange-200 text-stone-700">
              <span>{weatherRec.weather.city}</span>
              <span>•</span>
              <span>{weatherRec.weather.temperatureC}°C {weatherRec.weather.condition}</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-500">
                {weatherRec.weather.source === 'open-meteo-live' ? 'LIVE' : 'SEASONAL'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {weatherRec.dishes.map((d) => (
              <div
                key={d.id}
                className="p-3 rounded-xl bg-white border border-orange-100 flex flex-col justify-between gap-2 shadow-sm"
              >
                <div>
                  <p className="text-xs font-bold text-stone-900 line-clamp-1">{d.name}</p>
                  <p className="text-[11px] text-stone-500 truncate">{d.restaurant_name}</p>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs font-bold text-stone-800">₹{d.price}</span>
                  <button
                    onClick={() => handleAdd(d.id)}
                    className="px-2.5 py-1 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-[11px] font-semibold flex items-center gap-0.5"
                  >
                    <Plus className="w-3 h-3" /> Add
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {selected ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <button
                onClick={() => setSelected(null)}
                className="text-xs font-semibold text-brand-600 hover:underline mb-1"
              >
                ← Back to restaurants
              </button>
              <h3 className="text-lg font-bold text-stone-900">{selected.name}</h3>
              <p className="text-xs text-stone-500">{selected.cuisine} • {selected.open_hours}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {dishes.map((d) => (
              <div
                key={d.id}
                className={`p-4 rounded-2xl border bg-white flex flex-col justify-between gap-2 ${
                  d.safe_for_user ? 'border-stone-200' : 'border-red-200 bg-red-50/40 opacity-80'
                }`}
              >
                <div className="flex justify-between gap-2">
                  <div>
                    <p className="font-semibold text-sm text-stone-900">{d.name}</p>
                    <div className="flex flex-wrap gap-1 mt-1">
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          d.veg_type === 'veg'
                            ? 'bg-emerald-50 text-emerald-700'
                            : d.veg_type === 'egg'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {d.veg_type.toUpperCase()}
                      </span>
                      {d.jain_friendly && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-lime-50 text-lime-700">
                          JAIN
                        </span>
                      )}
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-orange-50 text-orange-700 flex items-center gap-0.5">
                        <Flame className="w-2.5 h-2.5" /> {d.spice_level}/5
                      </span>
                      {d.allergens.map((a) => (
                        <span key={a} className="text-[10px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-600">
                          {a}
                        </span>
                      ))}
                    </div>
                  </div>
                  <p className="font-bold text-stone-900 text-sm">₹{d.price}</p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-stone-100">
                  <span className="text-xs text-stone-500">~{d.eta_minutes} min • ★ {d.rating}</span>
                  {d.safe_for_user ? (
                    <button
                      onClick={() => handleAdd(d.id)}
                      className="px-3 py-1 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  ) : (
                    <span className="text-[10px] font-semibold text-red-600 flex items-center gap-1">
                      <ShieldAlert className="w-3.5 h-3.5" /> Blocked
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : loading ? (
        <div className="text-center py-12 text-stone-400 text-sm">Loading restaurants...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {restaurants.map((r) => (
            <button
              key={r.id}
              onClick={() => openMenu(r)}
              className="text-left p-4 rounded-2xl bg-white border border-stone-200 hover:border-brand-300 hover:shadow-md transition flex flex-col gap-2"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-bold text-stone-900 text-sm">{r.name}</h3>
                <span className="flex items-center gap-0.5 text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                  <Star className="w-3 h-3 fill-emerald-600" /> {r.rating}
                </span>
              </div>
              <p className="text-xs text-stone-500">{r.cuisine} • {r.city}</p>
              <p className="text-xs text-stone-600 line-clamp-2">{r.description}</p>
              {r.data_warning && (
                <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded w-fit">
                  🛡️ Prompt injection sanitized
                </span>
              )}
              <div className="flex items-center justify-between text-xs text-stone-500 pt-2 border-t border-stone-100 mt-auto">
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3" /> ~{r.eta_minutes} min
                </span>
                <span className="font-semibold text-stone-700">{r.safe_dish_count} safe dishes</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

