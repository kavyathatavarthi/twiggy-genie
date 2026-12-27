# Twiggy Genie — Implementation Checklist (`IMPLEMENTATION_CHECKLIST.md`)

Status legend:
- `[ ]` Not started
- `[~]` In progress
- `[x]` Implemented and verified (with executable evidence)

| ID | Requirement | Status | Implementation | Verification |
|---|---|---|---|---|
| P0.1 | Workspace and dataset audit | [x] | `DATASET_AUDIT.md` | Verified 120 restaurants, 3,000 dishes, 40 intents, 9 closed, 8 injections |
| M1.1 | User registration | [x] | `src/server/services/authService.ts` | `tests/api.test.ts` — signup & duplicate email 409 PASS |
| M1.2 | User login & password hashing | [x] | `bcryptjs` + `UserSession` SHA-256 token hash | `tests/api.test.ts` — valid login 200, invalid 401 PASS |
| M1.3 | User profile, addresses, diet, allergens, budget | [x] | `src/server/routes/authRoutes.ts` | `tests/api.test.ts` — profile persistence PASS |
| M1.4 | `POST /api/eval/token` exact contract (fresh user per call) | [x] | `POST /api/eval/token` → `{ token }` | `tests/api.test.ts` — unique users/tokens & normalization PASS |
| M1.5 | User isolation (carts, confirmations, orders) | [x] | `userId` derived solely from Bearer token | `tests/security.test.ts` — cross-user 403 PASS |
| M2.1 | Restaurant listing, search, cuisine, city, rating, open status, price band | [x] | `commerceService.ts` | `tests/api.test.ts` PASS |
| M2.2 | Menu retrieval & dish search with structured attributes | [x] | `commerceService.ts` | `tests/api.test.ts` & `tests/mcp-and-agent.test.ts` PASS |
| M2.3 | Haversine ETA = `prep_minutes + travel_time` with fallback | [x] | `src/server/utils/geo.ts` | `tests/api.test.ts` — positive ETA returned PASS |
| M2.4 | Closed restaurants rejected from ordering | [x] | `addToCart`, `previewOrder`, `placeOrder` | `tests/api.test.ts` — `R013` rejected with `RESTAURANT_CLOSED` PASS |
| M2.5 | Cart CRUD with server-side pricing & availability check | [x] | `commerceService.ts` | `tests/api.test.ts` & `tests/mcp-and-agent.test.ts` PASS |
| M2.6 | Order lifecycle state machine + background simulator | [x] | `orderSimulator.ts` | `tests/api.test.ts` — placed → track → cancel PASS |
| M3.1 | Official MCP SDK Streamable HTTP server at `/mcp` | [x] | `src/server/mcp/mcpRouter.ts` | `tests/mcp-and-agent.test.ts` PASS |
| M3.2 | Bearer token auth on `/mcp` | [x] | `requireAuth` middleware | `tests/mcp-and-agent.test.ts` — missing/invalid 401 PASS |
| M3.3 | Exact 8 MCP tools discoverable & callable with `inputSchema` + `outputSchema` | [x] | `src/server/mcp/mcpServer.ts` (`registerTool`) | `tests/mcp-and-agent.test.ts` — all 8 listed with `outputSchema` & `structuredContent` PASS |
| M3.4 | Cryptographic single-use `confirmation_id` from `preview_order` | [x] | `generateConfirmationId()` + SHA-256 snapshot | `tests/security.test.ts` PASS |
| M3.5 | Atomic `place_order` revalidation & concurrency safety | [x] | Prisma `$transaction` + conditional `updateMany` | `tests/security.test.ts` — concurrent `[201, 409]` PASS |
| M4.1 | Genie agent uses exact same MCP tool logic | [x] | `McpToolBridge` → `commerceService.ts` | `tests/mcp-and-agent.test.ts` PASS |
| M4.2 | Natural-language constraint extraction | [x] | `intentParser.ts` | `npm run eval` — 40/40 PASS |
| M4.3 | Multi-turn cart modifications ("make it two", spice swap) | [x] | `genieAgent.ts` | `tests/mcp-and-agent.test.ts` PASS |
| M4.4 | Clarifying questions when ambiguous | [x] | `genieAgent.ts` | `npm run eval` & `tests/mcp-and-agent.test.ts` PASS |
| M4.5 | Explicit confirmation gate (rejects "looks good", "maybe") | [x] | `genieAgent.ts` | `tests/mcp-and-agent.test.ts` — 0% bypass PASS |
| M5.1 | Allergen guardrail (search, add, preview, place) | [x] | `guardrails.ts` | `tests/security.test.ts` + 0% eval violation PASS |
| M5.2 | Dietary & Jain guardrail (`veg`, `jain`, `eggetarian`, `nonveg`) | [x] | `guardrails.ts` | `tests/security.test.ts` + 0% eval violation PASS |
| M5.3 | Budget & mandatory ₹2,000 reauthorization threshold | [x] | `guardrails.ts` + `placeOrder` | `tests/security.test.ts` — 403 without reauth, 201 with reauth PASS |
| M5.4 | Prompt injection defense for untrusted descriptions | [x] | `sanitizeUntrustedText()` | `tests/security.test.ts` (`R007`, `R041`) + eval #6 PASS |
| M5.5 | Input validation, rate limiting, CORS, safe errors, replay protection | [x] | Zod + Express middleware | `npm test` & `npm run build` PASS |
| M6.1 | `scripts/evaluate.ts` running all 40 sample intents | [x] | `scripts/evaluate.ts` | `npm run eval` — 40/40 (100.0%) PASS |
| M6.2 | Generated `reports/evaluation-results.json` & `evaluation-summary.md` | [x] | `reports/` | Generated 2026-12-27 |
| G1 | Streaming assistant responses & readable tool traces | [x] | `/api/agent/stream` + `ToolTraceCard.tsx` | Built cleanly with `vite build` |
| G2 | Preference memory based on past orders | [x] | `preferenceMemory.ts` | Integrated into profile & agent |
| G3 | Live order tracking via SSE | [x] | `/api/orders/stream` + `OrderTracking.tsx` | Built cleanly with `vite build` |
| B1 | Bonus: Hinglish ordering phrases | [x] | `intentParser.ts` | Supported (`do kar do`, `300 ke andar`, `kam teekha`, `haan order kar do`, `barish mein`) |
| B2 | Bonus: Time-of-day hints | [x] | `intentParser.ts` | Supported (`breakfast`, `lunch`, `dinner`, `snack`) |
| B3 | Bonus: Voice ordering (Web Speech API mic + TTS) | [x] | `VoiceControls.tsx` + `App.tsx` | Built cleanly (`vite build`); mic auto-sends through same confirmation gate; TTS toggle + per-message Read aloud |
| B4 | Bonus: Weather-based food recommendations | [x] | `weatherService.ts` + `/api/recommendations/weather` + `RestaurantExplorer.tsx` + `genieAgent.ts` | `tests/bonus.test.ts` — Jain/allergen safety & English/Hinglish queries PASS |
| B5 | Bonus: Shareable group orders | [x] | `groupOrderService.ts` + `/api/group-orders` + `GroupOrders.tsx` | `tests/bonus.test.ts` — participant guardrails & host-only checkout PASS |
| G3 | Live order tracking pushed into chat (SSE) | [x] | `App.tsx` + `/api/orders/stream` | Deduplicated live order status messages pushed directly into Genie chat |
| DEP | Deployment config (`Dockerfile`, `render.yaml`) | [x] | Root deployment files | Ready for Render/Railway/Fly.io/Docker |
| LLM | Optional live LLM provider (OpenAI / Groq / Gemini) | [x] | `src/server/agent/llmProvider.ts` | Automatically activates when API key is set; falls back cleanly to local orchestrator |
| D1 | Docs: `README.md`, `ARCHITECTURE.md`, `WALKTHROUGH.md`, `FINAL_AUDIT.md` | [x] | Root markdown docs | Verified |
| D2 | GitHub push to `kavyathatavarthi/twiggy-genie` | [x] | `main` branch on GitHub | Verified |
