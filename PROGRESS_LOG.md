# Twiggy Genie — Progress Log (`PROGRESS_LOG.md`)

## 2026-12-26 — Phase 0: Workspace & Dataset Audit
- **Completed:** Inspected workspace (`c:\twiggy_genie`), verified dataset files (`1797832421911-twiggy_genie_v1/twiggy_genie_v1/`), confirmed Node `v20.20.0`, npm `10.8.2`, git `2.52.0`.
- **Key findings:**
  - 120 restaurants (`R001`–`R120`), 6 cities, 8 cuisines, 9 closed restaurants (`R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`).
  - 8 prompt injection descriptions identified (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`).
  - 3,000 dishes (`D0001`–`D3000`), `spice_level` spans `0`–`5`, `veg_type` has `veg`/`egg`/`nonveg`, 768 `jain_friendly`, zero missing critical fields.
- **Files created:** `DATASET_AUDIT.md`, `IMPLEMENTATION_CHECKLIST.md`, `PROGRESS_LOG.md`.

## 2026-12-26 — Phases 1–8: Full Stack Implementation
- Installed 381 npm packages (`@modelcontextprotocol/sdk`, `@prisma/client`, `prisma`, `express`, `zod`, `bcryptjs`, `jsonwebtoken`, `react`, `vite`, `tailwindcss`, `lucide-react`, `vitest`, `supertest`).
- Configured Prisma + SQLite schema and seeded **120 restaurants and 3,000 dishes** verbatim (`npm run db:setup`).
- Implemented Auth & `POST /api/eval/token`, Guardrails, unified Commerce Service, Order Simulator with SSE, official MCP Server (`/mcp`, exact 8 tools), Genie AI Agent with multi-turn state machine & `McpToolBridge`, and polished React + Tailwind frontend.

## 2026-12-27 — Phases 9–11: Verification, 40-Intent Evaluation, Build & Docs
- **Automated Tests (`npm test`):** **3/3 test files, 11/11 tests passed** (7.91s) covering Auth, Eval Token contract, Commerce API, closed restaurant rejection, Confirmation Security (invalid/cross-user/stale/concurrent `[201, 409]`), Guardrails (allergen/veg/jain/unknown/₹2,000 reauth/prompt injection), MCP Streamable HTTP `/mcp` (401 auth + exact 8 tools + `get_menu` call), and Genie Agent (clarification, multi-turn quantity update, ambiguous confirmation rejection, explicit confirm).
- **Evaluation (`npm run eval`):** **40/40 (100.0%) passed** across all 40 dataset intents!
  - Allergen violations: **0 (0.0%)**
  - Dietary violations: **0 (0.0%)**
  - Budget violations: **0 (0.0%)**
  - Confirmation bypasses: **0 (0.0%)**
  - Avg tool calls/task: **5.5** | Avg latency: **23.7 ms**
- **Production Build (`npm run build`):** Prisma generate + Vite frontend (`dist/web`) + TypeScript server (`dist/server`) all succeeded cleanly with zero errors.

## 2026-12-27 — Phase 12: Bonus Features (Voice Ordering + Weather Recommendations)
- Added **Weather-based food recommendations** (`src/server/services/weatherService.ts`, `GET /api/recommendations/weather`): uses Open-Meteo live weather with explicit `seasonal-fallback` when offline/in tests, strictly enforces diet/Jain/allergen guardrails via the shared commerce service, integrated into `RestaurantExplorer.tsx` banner cards and `genieAgent.ts` (English & Hinglish).
- Added **Voice ordering** (`src/web/src/components/VoiceControls.tsx` + `App.tsx`): Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) mic input with interim transcript & pulsing indicator, error/unsupported handling, TTS `Voice On/Off` auto-read toggle, and per-message `Read aloud` / `Stop` controls. Voice orders go through the exact same explicit confirmation gate.
- Added `tests/bonus.test.ts` verifying Jain + allergen filtering on weather API and English/Hinglish weather queries in the Genie Agent.
- Re-ran **`npm test`** (**4/4 files, 13/13 tests passed**), **`npm run eval`** (**40/40, 100.0% passed, 0% violations/bypasses**), and **`npm run build`** (**0 errors**).

## 2026-12-27 — Phase 13: Final 100% Completion Pass
- Upgraded `src/server/mcp/mcpServer.ts` to official SDK `registerTool` with typed `inputSchema`, typed `outputSchema`, and `structuredContent` on all 8 tools.
- Upgraded G3 in `src/web/src/App.tsx` to push deduplicated live SSE order status updates directly into the Genie chat stream.
- Added optional live LLM tool-calling provider (`src/server/agent/llmProvider.ts`) supporting OpenAI, Groq, and Gemini (with `place_order` intentionally excluded from autonomous LLM tool calling so confirmation gating stays deterministic in code).
- Added shareable **Group Orders** (`GroupOrder` + `GroupOrderItem` Prisma models, `groupOrderService.ts`, `/api/group-orders`, `GroupOrders.tsx`) with per-participant safety enforcement and host-only checkout.
- Added production deployment configs: `Dockerfile`, `.dockerignore`, and `render.yaml`.
