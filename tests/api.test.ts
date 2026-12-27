import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/server/app.js';
import { prisma } from '../src/server/db.js';

const app = createApp();

describe('Auth, Eval Token Contract & Commerce API', () => {
  beforeAll(async () => {
    const count = await prisma.restaurant.count();
    expect(count).toBe(120);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('POST /api/eval/token creates a fresh unique user & usable bearer token on every call', async () => {
    const r1 = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: ['peanuts'], city: 'Bangalore', budget: 500 });
    const r2 = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'eggetarian', allergens: [], city: 'Mumbai', budget: 800 });

    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    expect(typeof r1.body.token).toBe('string');
    expect(typeof r2.body.token).toBe('string');
    expect(r1.body.token).not.toBe(r2.body.token);

    // Verify allergen & city normalization persisted
    const p1 = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${r1.body.token}`);
    expect(p1.status).toBe(200);
    expect(p1.body.profile.diet).toBe('veg');
    expect(p1.body.profile.allergens).toContain('peanut');
    expect(p1.body.profile.city).toBe('Bengaluru');

    const p2 = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${r2.body.token}`);
    expect(p2.status).toBe(200);
    expect(p2.body.profile.diet).toBe('eggetarian');
    expect(p2.body.profile.id).not.toBe(p1.body.profile.id);
  });

  it('handles signup, login, duplicate email, and invalid credentials', async () => {
    const email = `test_${Date.now()}@twiggy.test`;
    const signup = await request(app).post('/api/auth/signup').send({
      email,
      name: 'Test User',
      password: 'Password123!',
      diet: 'veg',
      allergens: ['dairy'],
      city: 'Pune',
      budget: 400,
    });
    expect(signup.status).toBe(201);
    expect(signup.body.token).toBeTruthy();

    const dup = await request(app).post('/api/auth/signup').send({
      email,
      name: 'Dup User',
      password: 'Password123!',
    });
    expect(dup.status).toBe(409);

    const badLogin = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'WrongPassword!' });
    expect(badLogin.status).toBe(401);

    const goodLogin = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'Password123!' });
    expect(goodLogin.status).toBe(200);
    expect(goodLogin.body.token).toBeTruthy();
  });

  it('searches restaurants with preserved IDs, Haversine ETA, and blocks closed restaurants', async () => {
    const tokenRes = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1000 });
    const token = tokenRes.body.token;

    const search = await request(app)
      .get('/api/restaurants?city=Bengaluru&limit=20')
      .set('Authorization', `Bearer ${token}`);
    expect(search.status).toBe(200);
    expect(search.body.restaurants.length).toBeGreaterThan(0);
    expect(search.body.restaurants[0].eta_minutes).toBeGreaterThan(0);

    // Closed restaurant R013 must be rejected when adding to cart
    const closedMenu = await request(app)
      .get('/api/restaurants/R013/menu')
      .set('Authorization', `Bearer ${token}`);
    expect(closedMenu.status).toBe(200);
    expect(closedMenu.body.restaurant.is_open).toBe(false);
    const closedDish = closedMenu.body.dishes[0];

    const addClosed = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dish_id: closedDish.id, quantity: 1 });
    expect(addClosed.status).toBe(400);
    expect(addClosed.body.error.code).toBe('RESTAURANT_CLOSED');
  });

  it('supports full order lifecycle (preview -> place -> track -> cancel)', async () => {
    const tokenRes = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1000 });
    const token = tokenRes.body.token;

    // Add D0001 from open restaurant R001
    const add = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dish_id: 'D0001', quantity: 1 });
    expect(add.status).toBe(200);
    expect(add.body.items[0].dish_id).toBe('D0001');

    const preview = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`);
    expect(preview.status).toBe(200);
    expect(preview.body.confirmation_id).toMatch(/^cfm_/);

    const placed = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmation_id: preview.body.confirmation_id });
    expect(placed.status).toBe(201);
    expect(placed.body.status).toBe('PLACED');

    const tracked = await request(app)
      .get(`/api/orders/${placed.body.order_id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(tracked.status).toBe(200);
    expect(tracked.body.status).toBe('PLACED');

    const cancelled = await request(app)
      .post(`/api/orders/${placed.body.order_id}/cancel`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Changed mind' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('CANCELLED');
  });
});

