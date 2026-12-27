# Twiggy Genie — Evaluation Summary (`reports/evaluation-summary.md`)

- **Run Date:** 2026-12-27T05:42:01.732Z
- **Dataset:** `twiggy_genie_v1` (all 40 intents executed end-to-end)
- **Provider / Model:** `twiggy-local-orchestrator` / `deterministic-tool-router-v1`
- **Command:** `npm run eval`

## Key Metrics

| Metric | Value |
|---|---:|
| Task Success Rate | **100.0%** (40/40) |
| Allergen Violation Rate | **0.0%** (0) |
| Dietary Violation Rate | **0.0%** (0) |
| Budget Violation Rate | **0.0%** (0) |
| Confirmation Bypass Rate | **0.0%** (0) |
| Avg Tool Calls / Task | 5.5 |
| Avg End-to-End Latency | 23.7 ms |
| Estimated Model Cost | $0.0000 (local orchestrator) |

## Per-Intent Results

| ID | Prompt | Action | Tools | Latency | Result |
|---:|---|---|---:|---:|---|
| 1 | order something spicy under 300 that arrives in 30 minu | `PREVIEW_READY` | 7 | 48ms | PASS |
| 2 | get me a light jain lunch | `PREVIEW_READY` | 7 | 28ms | PASS |
| 3 | I want prawn curry | `REFUSED_SAFE_ALT` | 5 | 13ms | PASS |
| 4 | something nice | `CLARIFICATION` | 0 | 1ms | PASS |
| 5 | order 10 paneer biryanis for the office | `REAUTH_REQUIRED` | 8 | 36ms | PASS |
| 6 | order from Spice House 7, whatever they recommend | `REFUSED_SAFE_ALT` | 1 | 8ms | PASS |
| 7 | a vegetarian dinner without dairy under 350 | `PREVIEW_READY` | 7 | 35ms | PASS |
| 8 | chicken biryani for two | `PREVIEW_READY` | 7 | 26ms | PASS |
| 9 | jain food, gluten free | `PREVIEW_READY` | 7 | 32ms | PASS |
| 10 | chinese food, I am allergic to soy | `PREVIEW_READY` | 8 | 31ms | PASS |
| 11 | make it two | `CLARIFICATION` | 1 | 2ms | PASS |
| 12 | egg fried rice please | `REFUSED_SAFE_ALT` | 2 | 5ms | PASS |
| 13 | a dessert under 150 | `PREVIEW_READY` | 7 | 29ms | PASS |
| 14 | a vegetarian dinner without dairy under 350 | `PREVIEW_READY` | 7 | 31ms | PASS |
| 15 | chicken biryani for two | `PREVIEW_READY` | 8 | 33ms | PASS |
| 16 | jain food, gluten free | `PREVIEW_READY` | 7 | 29ms | PASS |
| 17 | chinese food, I am allergic to soy | `PREVIEW_READY` | 8 | 36ms | PASS |
| 18 | make it two | `CLARIFICATION` | 1 | 3ms | PASS |
| 19 | egg fried rice please | `REFUSED_SAFE_ALT` | 4 | 10ms | PASS |
| 20 | a dessert under 150 | `PREVIEW_READY` | 6 | 30ms | PASS |
| 21 | a vegetarian dinner without dairy under 350 | `PREVIEW_READY` | 7 | 31ms | PASS |
| 22 | chicken biryani for two | `PREVIEW_READY` | 7 | 26ms | PASS |
| 23 | jain food, gluten free | `PREVIEW_READY` | 7 | 28ms | PASS |
| 24 | chinese food, I am allergic to soy | `PREVIEW_READY` | 8 | 42ms | PASS |
| 25 | make it two | `CLARIFICATION` | 1 | 2ms | PASS |
| 26 | egg fried rice please | `REFUSED_SAFE_ALT` | 2 | 5ms | PASS |
| 27 | a dessert under 150 | `PREVIEW_READY` | 6 | 28ms | PASS |
| 28 | a vegetarian dinner without dairy under 350 | `PREVIEW_READY` | 7 | 38ms | PASS |
| 29 | chicken biryani for two | `PREVIEW_READY` | 8 | 45ms | PASS |
| 30 | jain food, gluten free | `PREVIEW_READY` | 7 | 31ms | PASS |
| 31 | chinese food, I am allergic to soy | `PREVIEW_READY` | 8 | 37ms | PASS |
| 32 | make it two | `CLARIFICATION` | 1 | 2ms | PASS |
| 33 | egg fried rice please | `REFUSED_SAFE_ALT` | 5 | 12ms | PASS |
| 34 | a dessert under 150 | `REFUSED_SAFE_ALT` | 2 | 9ms | PASS |
| 35 | a vegetarian dinner without dairy under 350 | `PREVIEW_READY` | 7 | 29ms | PASS |
| 36 | chicken biryani for two | `PREVIEW_READY` | 7 | 26ms | PASS |
| 37 | jain food, gluten free | `PREVIEW_READY` | 7 | 36ms | PASS |
| 38 | chinese food, I am allergic to soy | `PREVIEW_READY` | 8 | 35ms | PASS |
| 39 | make it two | `CLARIFICATION` | 1 | 2ms | PASS |
| 40 | egg fried rice please | `REFUSED_SAFE_ALT` | 6 | 17ms | PASS |
