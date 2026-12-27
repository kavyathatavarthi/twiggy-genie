import React, { useState } from 'react';
import { Save, ShieldCheck } from 'lucide-react';
import { api } from '../api';
import type { UserProfile } from '../types';

const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];
const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];

interface Props {
  user: UserProfile;
  onUpdated: (user: UserProfile) => void;
}

export const ProfileSettings: React.FC<Props> = ({ user, onUpdated }) => {
  const [name, setName] = useState(user.name);
  const [diet, setDiet] = useState(user.diet);
  const [city, setCity] = useState(user.city);
  const [budget, setBudget] = useState(user.budget);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [saved, setSaved] = useState(false);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.updateProfile({ name, diet, city, budget, allergens });
    onUpdated(res.profile);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <div className="bg-white rounded-3xl border border-stone-200 p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-6 h-6 text-brand-500" />
          <div>
            <h2 className="text-lg font-bold text-stone-900">Safety & Dining Preferences</h2>
            <p className="text-xs text-stone-500">Enforced strictly by the backend on REST, MCP, and Genie Agent.</p>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">Display Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">Dietary Preference</label>
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value as UserProfile['diet'])}
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm bg-white"
              >
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-Vegetarian</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm bg-white"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">
              Default Spending Budget: ₹{budget}
            </label>
            <input
              type="range"
              min={150}
              max={3000}
              step={50}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
              className="w-full accent-brand-500"
            />
            <p className="text-[11px] text-stone-400 mt-0.5">
              Orders above ₹2,000 always trigger mandatory renewed authorization.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-2">Blocked Allergens</label>
            <div className="flex flex-wrap gap-2">
              {ALLERGENS.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => toggleAllergen(a)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                    allergens.includes(a)
                      ? 'bg-red-50 border-red-300 text-red-700'
                      : 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  {a.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold flex items-center gap-2"
            >
              <Save className="w-4 h-4" /> Save Preferences
            </button>
            {saved && <span className="text-xs font-semibold text-emerald-600">Saved!</span>}
          </div>
        </form>
      </div>
    </div>
  );
};

