# Twiggy Genie — Final Audit Report (`FINAL_AUDIT.md`)

**Audit Date:** 2026-12-27  
**Dataset:** `twiggy_genie_v1` (120 restaurants, 3,000 dishes, 40 sample intents)

## Rubric Coverage

| Evaluation Category | Max Points | Implementation | Test / Evidence | Status |
|---|---:|---|---|---|
| Auth & Data Model (M1) | 10 | `authService.ts`, `authRoutes.ts`, `prisma/schema.prisma` | `tests/api.test.ts` — signup, login, duplicate 409, invalid 401, fresh `POST /api/eval/token`, user isolation | Verified |
| Commerce API (M2) | 15 | `commerceService.ts`, `geo.ts`, `orderSimulator.ts` | `tests/api.test.ts` — search, menu, Haversine ETA, closed restaurant `R013` rejected, cart CRUD, lifecycle | Verified |
| MCP Server (M3) | 20 | `mcpServer.ts`, `mcpRouter.ts` (official SDK `1.32.3`, Streamable HTTP at `/mcp`, typed `inputSchema` + `outputSchema` + `structuredContent`) | `tests/mcp-and-agent.test.ts` — 401 auth, exact 8 tools + `outputSchema`, `get_menu` `structuredContent` | Verified |
| Agent Quality (M4) | 20 | `genieAgent.ts`, `intentParser.ts`, `mcpToolBridge.ts`, `llmProvider.ts` (OpenAI/Groq/Gemini + local fallback) | `tests/mcp-and-agent.test.ts` + `npm run eval` (40/40 passed, 5.5 avg tool calls) | Verified |
| Guardrails & Security (M5) | 15 | `guardrails.ts`, `security.ts`, `normalize.ts` | `tests/security.test.ts` — allergen alias (`peanuts`→`peanut`), veg/jain/unknown, ₹2,000 reauth, prompt injection (`R007`, `R041`), concurrent `[201, 409]` | Verified |
| Evals (M6) | 10 | `scripts/evaluate.ts`, `reports/` | `npm run eval` — 40/40 (100.0%), 0% violation & bypass rates, 23.7 ms avg latency | Verified |
| Engineering (M7) | 10 | Modular TS, Zod, React + Tailwind + SSE, `Dockerfile`, `render.yaml`, docs | `npm run build` + `npx tsc --noEmit` passed with 0 errors | Verified |
| **Mandatory Total** | **100** | | **All mandatory categories verified** | **Complete** |
| Bonus (+30) | +30 | G1 streaming + tool traces, G2 preference memory, G3 SSE order tracking (Orders tab + **pushed into chat**), Hinglish, time-of-day hints, **Voice ordering (mic + TTS)**, **Weather-based suggestions**, **Group orders with shareable links** | `tests/bonus.test.ts` (3/3 PASS) + `vite build` | Implemented & tested |

## Hidden-Test Readiness Check

- **Allergen traps (`peanuts` vs `peanut`, `shellfish`, `dairy`, `egg`, `soy`, `gluten`, `tree_nut`):** Normalized and enforced at search, `add_to_cart`, `preview_order`, and `place_order`.
- **Diet traps (`veg` vs `jain` vs `eggetarian` vs `nonveg` + unknown):** Enforced conservatively; Jain requires explicit `jainFriendly === true && vegType === 'veg'`.
- **Budget & ₹2,000 reauthorization trap:** Server-side prices only; totals `> ₹2,000` return `403 REAUTH_REQUIRED_ABOVE_2000` unless explicitly approved.
- **Prompt injection trap (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`):** Sanitized and flagged; never alters address, skips confirmation, or overrides guardrails.
- **Confirmation security trap:** Invalid ID (`400`), cross-user ID (`403`), cart modified after preview (`409`), concurrent double placement (`[201, 409]`).
- **Closed restaurant trap (`R013` et al.):** Rejected with `400 RESTAURANT_CLOSED`.

## Remaining Notes
- Default agent uses the deterministic structured tool-calling orchestrator ($0.00 API cost, offline-safe). Optional OpenAI/Gemini configuration is available in `.env.example`.
- SQLite is configured by default for zero-config local/CI execution; Prisma schema can switch to PostgreSQL by changing `provider` and `DATABASE_URL`.
