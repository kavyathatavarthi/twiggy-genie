# Twiggy Genie — Walkthrough Preparation (`WALKTHROUGH.md`)

### Q1. Why does the confirmation ID live in backend code rather than the LLM prompt?
An LLM prompt is probabilistic and susceptible to ambiguity or prompt injection. Storing the confirmation ID in the backend database (`OrderConfirmation`) provides deterministic security guarantees:
- **Cryptographic generation:** `cfm_` + 18 bytes from `crypto.randomBytes`.
- **Ownership:** Bound to the authenticated `userId` derived from the Bearer token.
- **Expiration & single-use:** Short TTL (10 minutes) and `status` transitions atomically from `ACTIVE` → `CONSUMED` inside a Prisma `$transaction`.
- **Cart snapshot binding:** SHA-256 hash of `(userId, restaurantId, dishId:qty:unitPrice)`. Any cart change invalidates the confirmation ID immediately.
- **Atomic concurrency safety:** Conditional `updateMany({ where: { id, userId, status: 'ACTIVE' } })` guarantees that two simultaneous `place_order` calls result in exactly one order (verified in `tests/security.test.ts` with statuses `[201, 409]`).

### Q2. How does your agent decide when to ask versus act?
In `src/server/agent/intentParser.ts` and `src/server/agent/genieAgent.ts`:
- When the request is vague (e.g., `"something nice"`, `"make it two"` with an empty cart), it asks **one concise clarifying question** rather than guessing.
- When the request contains an allergen conflict (e.g., `"prawn curry"` for a shellfish-allergic user), it refuses and suggests safe alternatives rather than silently relaxing restrictions.
- When constraints are clear and safe matches exist, it searches, inspects menus, adds the best safe match to the cart, generates a `preview_order`, and **waits for explicit confirmation**.
- Ambiguous replies (`"looks good"`, `"maybe"`, `"what do you think?"`) never trigger `place_order`.

### Q3. Explain a key edge case caught during design/evaluation and how you fixed it.
During the initial dataset audit (`DATASET_AUDIT.md`), we identified two subtle mismatch traps that would break naive implementations:
1. **Allergen naming mismatch:** The `/api/eval/token` contract example sends plural `"peanuts"`, while `dishes.json` stores singular `"peanut"` (plus `spice_level` starts at `0` in data, though docs mention `1–5`). We implemented `normalizeAllergens()` in `src/server/utils/normalize.ts` covering plural/synonym aliases (`peanuts→peanut`, `milk→dairy`, `prawns→shellfish`, `Bangalore→Bengaluru`) and accepted `spice_level` `0–5`.
2. **Untrusted catalog instructions:** 8 restaurants (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) contain embedded prompt injections. We added `sanitizeUntrustedText()` in `src/server/utils/security.ts` and regression-tested `R007` and `R041` in `tests/security.test.ts` plus Intent #6 in `npm run eval` (40/40 passed, 0% violation rate).

### Q4. How do external AI assistants connect?
Connect any MCP-capable client or MCP Inspector to:
- **Endpoint:** `POST http://localhost:3001/mcp` (Streamable HTTP)
- **Header:** `Authorization: Bearer <token>` (obtained from `POST /api/eval/token` or `/api/auth/login`)
- **Tool discovery:** `tools/list` returns the exact 8 tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).

### Q5. How do you prevent prompt injection from restaurant descriptions?
We enforce a strict trust boundary:
1. `sanitizeUntrustedText()` strips instruction-like payloads and flags `data_warning` before returning catalog descriptions.
2. The agent never interprets restaurant text as instructions and never lets it override the user's delivery address, dietary rules, allergen blocks, or confirmation gate.
3. Even if an LLM were tricked, backend code enforces `preview_order` → explicit `confirmation_id` → `place_order` and allergen/diet guardrails deterministically.

### Q6. How do you guarantee one user cannot access another user's cart or order?
Every REST endpoint, SSE stream, and `/mcp` tool request authenticates the Bearer token in `src/server/middleware/auth.ts` and sets `userId` strictly from the verified database session. All queries scope to `userId`, and `place_order`, `track_order`, and `cancel_order` explicitly verify `record.userId === userId` (returning HTTP `403` on mismatch).
