import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/server/app.js';

const app = createApp();

async function makeEvalToken(profile: {
  diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergens: string[];
  city: string;
  budget: number;
}) {
  const res = await request(app).post('/api/eval/token').send(profile);
  expect(res.status).toBe(201);
  return res.body.token as string;
}

describe('Bonus Features — Weather Recommendations & Voice/Hinglish Queries', () => {
  it('GET /api/recommendations/weather returns weather metadata and enforces Jain + allergen guardrails', async () => {
    const token = await makeEvalToken({
      diet: 'jain',
      allergens: ['peanut', 'dairy'],
      city: 'Mumbai',
      budget: 500,
    });

    const res = await request(app)
      .get('/api/recommendations/weather?city=Mumbai&limit=6')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.weather.city).toBe('Mumbai');
    expect(typeof res.body.weather.temperatureC).toBe('number');
    expect(['open-meteo-live', 'seasonal-fallback']).toContain(res.body.weather.source);
    expect(res.body.appliedDiet).toBe('jain');
    expect(res.body.appliedAllergens).toEqual(['dairy', 'peanut']);
    expect(Array.isArray(res.body.dishes)).toBe(true);

    // Every recommended dish must strictly pass Jain + allergen rules
    for (const d of res.body.dishes) {
      expect(d.veg_type).toBe('veg');
      expect(d.jain_friendly).toBe(true);
      expect(d.allergens).not.toContain('peanut');
      expect(d.allergens).not.toContain('dairy');
    }
  });

  it('Genie Agent handles English and Hinglish weather queries without bypassing confirmation', async () => {
    const token = await makeEvalToken({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });

    const eng = await request(app)
      .post('/api/agent/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: 'Suggest food for rainy weather' });
    expect(eng.status).toBe(200);
    expect(eng.body.action).toBe('SEARCHED');
    expect(eng.body.reply).toMatch(/rainy/i);
    expect(eng.body.traces.some((t: { tool: string }) => t.tool === 'weather_recommendations')).toBe(true);

    const hinglish = await request(app)
      .post('/api/agent/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: 'barish mein kya khaye in Pune' });
    expect(hinglish.status).toBe(200);
    expect(hinglish.body.action).toBe('SEARCHED');
    expect(hinglish.body.reply).toMatch(/Pune/i);
  });

  it('Group Orders enforce per-user guardrails and host-only checkout permissions', async () => {
    const hostToken = await makeEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1500 });
    const friendToken = await makeEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });

    // Host creates group order at open restaurant R001
    const created = await request(app)
      .post('/api/group-orders')
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ restaurant_id: 'R001', title: 'Team Lunch' });
    expect(created.status).toBe(201);
    const shareCode = created.body.share_code as string;
    expect(shareCode).toMatch(/^[A-F0-9]{8}$/);

    // Friend joins and adds veg dish D0001 (Mysore Masala Dosa)
    const addFriend = await request(app)
      .post(`/api/group-orders/${shareCode}/items`)
      .set('Authorization', `Bearer ${friendToken}`)
      .send({ dish_id: 'D0001', quantity: 1 });
    expect(addFriend.status).toBe(201);
    expect(addFriend.body.item_count).toBe(1);

    // Non-host cannot load group order to checkout
    const friendLoad = await request(app)
      .post(`/api/group-orders/${shareCode}/load-to-cart`)
      .set('Authorization', `Bearer ${friendToken}`);
    expect(friendLoad.status).toBe(403);

    // Host loads group order into cart cleanly
    const hostLoad = await request(app)
      .post(`/api/group-orders/${shareCode}/load-to-cart`)
      .set('Authorization', `Bearer ${hostToken}`);
    expect(hostLoad.status).toBe(200);
    expect(hostLoad.body.items[0].dish_id).toBe('D0001');
  });
});
