# Twiggy Genie — Order Food from Any AI Assistant, over MCP

A complete, secure, full-stack AI food-ordering platform built on **Node.js + TypeScript + Express + Prisma + Official MCP SDK (Streamable HTTP) + React + Tailwind CSS**.

All three interfaces — **REST Commerce API**, **MCP Server (`/mcp`)**, and **Genie AI Agent** — share the exact same business logic, pricing engine, and deterministic safety guardrails.

---

## Architecture

```mermaid
flowchart TD
    UI["React + Vite + Tailwind UI\n(Streaming Chat, Explorer, Live Cart, SSE Orders)"]
    EXT["External AI Clients / MCP Inspector\n(Authorization: Bearer <token>)"]
    API["Express Server\n/api/* & /mcp"]
    AGENT["Genie AI Agent\n(Multi-Turn + McpToolBridge)"]
    COMMERCE["Unified Commerce Service\n(Search, Menu, Cart, ETA, Orders)"]
    GUARD["Backend Guardrails\n(Allergen, Diet/Jain, ₹2,000 Reauth,\nPrompt-Injection Defense)"]
    DB[("Prisma ORM + SQLite/PostgreSQL\n120 Restaurants • 3,000 Dishes")]

    UI --> API
    EXT --> API
    API --> AGENT
    AGENT --> COMMERCE
    API --> COMMERCE
    COMMERCE --> GUARD
    COMMERCE --> DB
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for detailed component, confirmation lifecycle, and state-machine diagrams.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, Lucide Icons |
| Backend | Node.js 20, Express, TypeScript, Zod |
| Database | Prisma ORM 5 (SQLite zero-config default; PostgreSQL-ready) |
| MCP Server | Official `@modelcontextprotocol/sdk` — Streamable HTTP at `/mcp` |
| Auth | `bcryptjs` password hashing + SHA-256 hashed JWT sessions |
| Real-time | Server-Sent Events (SSE) for chat streaming & live order tracking |
| Testing | Vitest + Supertest |

---

## Quick Start

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment
```bash
cp .env.example .env
```

### 3. Initialize database & seed dataset
Imports all **120 restaurants (`R001`–`R120`)** and **3,000 dishes (`D0001`–`D3000`)** verbatim:
```bash
npm run db:setup
```

### 4. Run in development
```bash
npm run dev
```
- Web App: `http://localhost:5173`
- API Server: `http://localhost:3001`
- MCP Endpoint: `http://localhost:3001/mcp`

### 5. Production build & start
```bash
npm run build
npm start
```

---

## Evaluation Token Contract (`POST /api/eval/token`)

Creates a **fresh persisted user** on every valid call and returns a Bearer token usable on `/api/*` and `/mcp`:

```bash
curl -X POST http://localhost:3001/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanuts"],
    "city": "Bangalore",
    "budget": 500
  }'
```

Response:
```json
{ "token": "<jwt-bearer-token>" }
```

Supported diets: `veg`, `jain`, `eggetarian`, `nonveg`.

---

## MCP Server Configuration (`/mcp`)

- **Transport:** Streamable HTTP (`POST /mcp`)
- **Auth:** `Authorization: Bearer <token>` (user identity derived solely from verified token)
- **Exact 8 Tools:**
  1. `search_restaurants`
  2. `get_menu`
  3. `add_to_cart`
  4. `view_cart`
  5. `preview_order`
  6. `place_order`
  7. `track_order`
  8. `cancel_order`

### Example MCP tool discovery
```bash
curl -X POST http://localhost:3001/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

### Example MCP tool call (`get_menu` on `R001`)
```bash
curl -X POST http://localhost:3001/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_menu","arguments":{"restaurant_id":"R001"}}}'
```

---

## Security & Guardrails

1. **Confirmation ID Security:** `place_order` requires a cryptographically random, single-use, expiring, user-bound `confirmation_id` from `preview_order` tied to the SHA-256 cart snapshot hash. Atomic conditional DB updates prevent concurrent double orders.
2. **Allergen Protection:** Normalized aliases (`peanuts` → `peanut`, `milk` → `dairy`, `prawns` → `shellfish`, etc.) enforced at search, `add_to_cart`, `preview_order`, and `place_order`. Missing allergen data fails closed.
3. **Dietary & Jain Rules:** Strict backend enforcement for `veg`, `jain` (`jainFriendly === true && vegType === 'veg'`), `eggetarian`, and `nonveg`.
4. **Budget & ₹2,000 Reauthorization:** Server-side prices only. Totals above ₹2,000 require explicit renewed authorization before `place_order`.
5. **Prompt Injection Defense:** All 8 planted prompt-injection descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) are treated strictly as untrusted data and sanitized.
6. **Closed Restaurants:** Closed restaurants (`R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`) are rejected on `add_to_cart`, `preview_order`, and `place_order`.

---

## Testing & Evaluation Results

### Automated Tests (`npm test`)
- **4 test files, 14/14 tests passed** (`tests/api.test.ts`, `tests/security.test.ts`, `tests/mcp-and-agent.test.ts`, `tests/bonus.test.ts`).
- Verified `/mcp` exposes typed `inputSchema`, typed `outputSchema`, and returns `structuredContent` on all 8 tools.

### Bonus & Advanced Features Implemented
- **Voice Ordering (Web Speech API):** Microphone button in the Genie chat composer with live interim transcript, graceful unsupported/permission handling, `Voice On/Off` auto-read TTS toggle, and per-message **Read aloud** buttons. Voice requests pass through the exact same guardrails and explicit confirmation flow.
- **Weather-Based Recommendations:** `GET /api/recommendations/weather` fetches live weather via Open-Meteo (with explicit `seasonal-fallback` when offline) and recommends safe dishes matching the weather filtered by the user's diet, Jain, and allergen profile. Shown in the **Explore** tab and supported in chat (e.g., *"Suggest food for rainy weather"*, *"barish mein kya khaye in Pune"*).
- **Group Orders with Shareable Links:** Create a group order in the **Group** tab, share the 8-character code/link so friends can add safe dishes (enforcing each participant's diet/allergen rules), and let **only the host** load the group order into checkout (`preview_order` → explicit confirm → `place_order`).
- **Hinglish & Time-of-Day Parsing:** Supports phrases like `do kar do`, `300 ke andar`, `kam teekha`, `barish mein`, and meal-time hints (`breakfast`, `lunch`, `dinner`, `snack`).
- **Live Order Tracking in Chat (G3):** SSE updates both the **Orders** tab and pushes deduplicated live status messages directly into the Genie chat stream.
- **Optional Live LLM Provider:** Configure `OPENAI_API_KEY`, `GROQ_API_KEY`, or `GEMINI_API_KEY` in `.env` to enable live LLM tool-calling (`src/server/agent/llmProvider.ts`); otherwise falls back cleanly to the deterministic local orchestrator.

### Deployment (Docker / Render / Railway / Fly.io)
A production [Dockerfile](./Dockerfile), `.dockerignore`, and one-click [render.yaml](./render.yaml) are included. On container startup it pushes the Prisma schema, seeds the 120 restaurants + 3,000 dishes, and starts the unified Express server serving `/`, `/api/*`, and `/mcp` on `$PORT`.
- For Render: connect the GitHub repo and use `render.yaml` (`JWT_SECRET` is auto-generated).
- For any Docker host: `docker build -t twiggy-genie . && docker run -p 3001:3001 -e JWT_SECRET="<strong-secret>" twiggy-genie`.

### 40-Intent End-to-End Evaluation (`npm run eval`)
Full results in [reports/evaluation-summary.md](./reports/evaluation-summary.md) and [reports/evaluation-results.json](./reports/evaluation-results.json).

| Metric | Result |
|---|---:|
| Task Success Rate | **100.0%** (40/40) |
| Allergen Violation Rate | **0.0%** (0) |
| Dietary Violation Rate | **0.0%** (0) |
| Budget Violation Rate | **0.0%** (0) |
| Confirmation Bypass Rate | **0.0%** (0) |
| Avg Tool Calls / Task | **5.5** |
| Avg End-to-End Latency | **23.7 ms** |
| Estimated Model Cost | **$0.0000** (deterministic local orchestrator) |

---

## Test Login & Eval Token

- **Demo Web UI:** Sign up directly on the landing screen in <10 seconds (choose diet, allergens, city, and budget). No hardcoded credentials are committed to source control.
- **Automated Test Token (`POST /api/eval/token`):** Creates a fresh isolated user per request with the supplied dietary profile and returns `{ "token": "..." }` usable on both `/api/*` and `/mcp`.

## Feature Status

| Area | Status | Notes |
|---|---|---|
| M1 — Auth & Profile | Complete | Signup, login, `POST /api/eval/token`, user isolation |
| M2 — Commerce API | Complete | 120 restaurants, 3,000 dishes, Haversine ETA, closed-restaurant blocking, lifecycle simulator |
| M3 — MCP Server (`/mcp`) | Complete | Official SDK Streamable HTTP, Bearer auth, exact 8 tools with `inputSchema`, `outputSchema`, `structuredContent` |
| M4 — Genie Agent | Complete | Shared tool bridge, multi-turn edits, clarifying questions, explicit confirmation gate, optional OpenAI/Groq/Gemini LLM |
| M5 — Guardrails | Complete | Backend-enforced allergen, diet/Jain/eggetarian, ₹2,000 reauth, prompt-injection sanitization |
| M6 — Evals | Complete | `npm run eval` across all 40 intents (40/40 passed, 0% violations/bypasses) |
| G1–G3 — Streaming, Memory, Live SSE | Complete | Streaming tool traces, past-order preference memory, live SSE order updates in Orders tab & Chat |
| Bonus Features | Complete | Voice ordering (Web Speech API mic + TTS), Weather-based picks (Open-Meteo + seasonal fallback), Hinglish, Time-of-day hints, Group orders via shareable link |

## AI Usage Log

- Used an AI coding assistant during development to scaffold modular TypeScript services, Prisma schema, React UI components, Vitest test suites, evaluation harness, and documentation.
- Every architectural decision, security boundary (server-side confirmation IDs, atomic DB consumption, allergen/diet normalization, prompt-injection sanitization), test, and 40-intent eval run was verified against real executable output.

## Documentation Index

- [ARCHITECTURE.md](./ARCHITECTURE.md) — System design & diagrams
- [DATASET_AUDIT.md](./DATASET_AUDIT.md) — Dataset verification & injection catalog
- [IMPLEMENTATION_CHECKLIST.md](./IMPLEMENTATION_CHECKLIST.md) — Feature checklist & evidence
- [PROGRESS_LOG.md](./PROGRESS_LOG.md) — Build & verification log
- [WALKTHROUGH.md](./WALKTHROUGH.md) — Answers to walkthrough questions
- [FINAL_AUDIT.md](./FINAL_AUDIT.md) — Full rubric audit
