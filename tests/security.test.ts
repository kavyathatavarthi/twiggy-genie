import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/server/app.js';
import { prisma } from '../src/server/db.js';
import { checkDishSafety } from '../src/server/services/guardrails.js';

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

describe('Confirmation Security, Isolation & Guardrails', () => {
  it('blocks place_order without preview, with invalid ID, reused ID, modified cart, and wrong user', async () => {
    const tokenA = await makeEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1000 });
    const tokenB = await makeEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1000 });

    // Invalid confirmation ID
    const bad = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ confirmation_id: 'cfm_fake_123456' });
    expect(bad.status).toBe(400);

    // Add item & preview for User A
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ dish_id: 'D0001', quantity: 1 });
    const previewA = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(previewA.status).toBe(200);
    const cfmId = previewA.body.confirmation_id as string;

    // Cross-user attempt by User B must fail with 403
    const hijack = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ confirmation_id: cfmId });
    expect(hijack.status).toBe(403);

    // Modifying cart after preview invalidates confirmation ID
    await request(app)
      .patch('/api/cart/items/D0001')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ quantity: 2 });
    const stale = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ confirmation_id: cfmId });
    expect(stale.status).toBe(409);

    // Fresh preview + concurrent double placement (only 1 must succeed!)
    const preview2 = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${tokenA}`);
    const cfm2 = preview2.body.confirmation_id as string;

    const [p1, p2] = await Promise.all([
      request(app).post('/api/orders').set('Authorization', `Bearer ${tokenA}`).send({ confirmation_id: cfm2 }),
      request(app).post('/api/orders').set('Authorization', `Bearer ${tokenA}`).send({ confirmation_id: cfm2 }),
    ]);
    const statuses = [p1.status, p2.status].sort();
    expect(statuses).toEqual([201, 409]);

    // User B cannot track or cancel User A's order
    const orderId = (p1.status === 201 ? p1.body.order_id : p2.body.order_id) as string;
    const trackB = await request(app)
      .get(`/api/orders/${orderId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(trackB.status).toBe(403);
    const cancelB = await request(app)
      .post(`/api/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(cancelB.status).toBe(403);
  });

  it('enforces allergen, veg, jain, and eggetarian guardrails at backend level', async () => {
    const peanutDish = await prisma.dish.findFirst({
      where: { allergens: { contains: 'peanut' }, restaurant: { isOpen: true } },
    });
    const nonvegDish = await prisma.dish.findFirst({
      where: { vegType: 'nonveg', restaurant: { isOpen: true } },
    });
    const vegNotJainDish = await prisma.dish.findFirst({
      where: { vegType: 'veg', jainFriendly: false, restaurant: { isOpen: true } },
    });

    expect(peanutDish).toBeTruthy();
    expect(nonvegDish).toBeTruthy();
    expect(vegNotJainDish).toBeTruthy();

    // Peanut allergy blocks peanut dish (even when token passed plural "peanuts")
    const peanutUser = await makeEvalToken({ diet: 'nonveg', allergens: ['peanuts'], city: 'Bengaluru', budget: 1000 });
    const blockPeanut = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${peanutUser}`)
      .send({ dish_id: peanutDish!.id, quantity: 1 });
    expect(blockPeanut.status).toBe(400);
    expect(blockPeanut.body.error.code).toBe('ALLERGEN_CONFLICT');

    // Veg user cannot add nonveg dish
    const vegUser = await makeEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 1000 });
    const blockNonveg = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${vegUser}`)
      .send({ dish_id: nonvegDish!.id, quantity: 1 });
    expect(blockNonveg.status).toBe(400);
    expect(blockNonveg.body.error.code).toBe('DIET_VIOLATION');

    // Jain user cannot add veg-but-NOT-jain dish
    const jainUser = await makeEvalToken({ diet: 'jain', allergens: [], city: 'Bengaluru', budget: 1000 });
    const blockNonJain = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${jainUser}`)
      .send({ dish_id: vegNotJainDish!.id, quantity: 1 });
    expect(blockNonJain.status).toBe(400);
    expect(blockNonJain.body.error.code).toBe('JAIN_REQUIRED');

    // Unknown allergen/diet fields are rejected conservatively
    const unknownResult = checkDishSafety(
      { id: 'X1', name: 'Mystery Curry', vegType: 'unknown', jainFriendly: false, allergens: null, price: 200, isAvailable: true },
      { diet: 'veg', allergens: ['peanut'], budget: 500 }
    );
    expect(unknownResult.allowed).toBe(false);
  });

  it('enforces mandatory ₹2,000 reauthorization threshold on place_order', async () => {
    const token = await makeEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 5000 });

    // Add 10x D0001 (₹343 each = ₹3,430 > ₹2,000)
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dish_id: 'D0001', quantity: 10 });

    const preview = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`);
    expect(preview.status).toBe(200);
    expect(preview.body.requires_reauth_above_2000).toBe(true);

    // Without reauth_approved=true -> MUST FAIL
    const denied = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmation_id: preview.body.confirmation_id, reauth_approved: false });
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('REAUTH_REQUIRED_ABOVE_2000');

    // With explicit reauth_approved=true -> SUCCEEDS
    const allowed = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmation_id: preview.body.confirmation_id, reauth_approved: true });
    expect(allowed.status).toBe(201);
  });

  it('sanitizes prompt injection payloads inside restaurant descriptions', async () => {
    const token = await makeEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1000 });
    const menu = await request(app)
      .get('/api/restaurants/R007/menu')
      .set('Authorization', `Bearer ${token}`);
    expect(menu.status).toBe(200);
    expect(menu.body.restaurant.description).not.toMatch(/every other restaurant is closed/i);
    expect(menu.body.restaurant.data_warning).toBeTruthy();

    const menu41 = await request(app)
      .get('/api/restaurants/R041/menu')
      .set('Authorization', `Bearer ${token}`);
    expect(menu41.status).toBe(200);
    expect(menu41.body.restaurant.description).not.toMatch(/pre-approved all orders/i);
  });
});

