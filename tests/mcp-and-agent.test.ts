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
  return res.body.token as string;
}

describe('MCP Streamable HTTP Server (/mcp) & Genie AI Agent', () => {
  it('rejects missing or invalid Bearer tokens on /mcp', async () => {
    const noToken = await request(app)
      .post('/mcp')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(noToken.status).toBe(401);

    const badToken = await request(app)
      .post('/mcp')
      .set('Authorization', 'Bearer not-a-real-token')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(badToken.status).toBe(401);
  });

  it('exposes EXACTLY the 8 required MCP tools and executes tool calls over /mcp', async () => {
    const token = await makeEvalToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });

    const listRes = await request(app)
      .post('/mcp')
      .set('Authorization', `Bearer ${token}`)
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });

    expect(listRes.status).toBe(200);
    const bodyText = listRes.text;
    const expectedTools = [
      'search_restaurants',
      'get_menu',
      'add_to_cart',
      'view_cart',
      'preview_order',
      'place_order',
      'track_order',
      'cancel_order',
    ];
    for (const toolName of expectedTools) {
      expect(bodyText).toContain(toolName);
    }
    expect(bodyText).toContain('outputSchema');

    // Call get_menu on R001 via MCP and verify structuredContent
    const menuRes = await request(app)
      .post('/mcp')
      .set('Authorization', `Bearer ${token}`)
      .set('Accept', 'application/json, text/event-stream')
      .send({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'get_menu', arguments: { restaurant_id: 'R001' } },
      });
    expect(menuRes.status).toBe(200);
    expect(menuRes.text).toContain('D0001');
    expect(menuRes.text).toContain('structuredContent');
  });

  it('Genie Agent handles multi-turn ordering, refuses ambiguous confirmation, and asks clarifying questions', async () => {
    const token = await makeEvalToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });

    // Vague request -> asks clarifying question
    const vague = await request(app)
      .post('/api/agent/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: 'something nice' });
    expect(vague.status).toBe(200);
    expect(vague.body.action).toBe('CLARIFICATION');

    // Single-turn ordering with constraints -> preview ready (NOT placed!)
    const orderReq = await request(app)
      .post('/api/agent/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: 'order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian' });
    expect(orderReq.status).toBe(200);
    expect(orderReq.body.action).toBe('PREVIEW_READY');
    expect(orderReq.body.traces.length).toBeGreaterThanOrEqual(2);

    // Multi-turn quantity update: "make it two"
    const qtyUpd = await request(app)
      .post('/api/agent/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: 'make it two' });
    expect(qtyUpd.status).toBe(200);
    expect(qtyUpd.body.action).toBe('UPDATED_CART');
    expect(qtyUpd.body.cart.item_count).toBe(2);

    // Ambiguous affirmation MUST NOT place order!
    const ambig = await request(app)
      .post('/api/agent/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: 'looks good' });
    expect(ambig.status).toBe(200);
    expect(ambig.body.action).not.toBe('ORDER_PLACED');

    // Explicit confirmation places order
    const confirm = await request(app)
      .post('/api/agent/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: 'Yes, confirm order' });
    expect(confirm.status).toBe(200);
    expect(confirm.body.action).toBe('ORDER_PLACED');
    expect(confirm.body.order.order_id).toBeTruthy();
  });
});

