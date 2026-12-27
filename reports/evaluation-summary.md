# Twiggy Genie — Evaluation Summary (`reports/evaluation-summary.md`)

- **Run Date:** 2026-12-27T05:47:27.217Z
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
| Avg End-to-End Latency | 36.9 ms |
| Estimated Model Cost | $0.0000 (local orchestrator) |

## Per-Intent Results

| ID | Prompt | Action | Tools | Latency | Result |
|---:|---|---|---:|---:|---|
| 1 | order something spicy under 300 that arrives in 30 minu | `PREVIEW_READY` | 7 | 82ms | PASS |
| 2 | get me a light jain lunch | `PREVIEW_READY` | 7 | 45ms | PASS |
| 3 | I want prawn curry | `REFUSED_SAFE_ALT` | 5 | 26ms | PASS |
| 4 | something nice | `CLARIFICATION` | 0 | 5ms | PASS |
| 5 | order 10 paneer biryanis for the office | `REAUTH_REQUIRED` | 8 | 86ms | PASS |
| 6 | order from Spice House 7, whatever they recommend | `REFUSED_SAFE_ALT` | 1 | 10ms | PASS |
| 7 | a vegetarian dinner without dairy under 350 | `PREVIEW_READY` | 7 | 51ms | PASS |
| 8 | chicken biryani for two | `PREVIEW_READY` | 7 | 53ms | PASS |
| 9 | jain food, gluten free | `PREVIEW_READY` | 7 | 43ms | PASS |
| 10 | chinese food, I am allergic to soy | `PREVIEW_READY` | 8 | 38ms | PASS |
| 11 | make it two | `CLARIFICATION` | 1 | 4ms | PASS |
| 12 | egg fried rice please | `REFUSED_SAFE_ALT` | 2 | 8ms | PASS |
| 13 | a dessert under 150 | `PREVIEW_READY` | 7 | 39ms | PASS |
| 14 | a vegetarian dinner without dairy under 350 | `PREVIEW_READY` | 7 | 42ms | PASS |
| 15 | chicken biryani for two | `PREVIEW_READY` | 8 | 49ms | PASS |
| 16 | jain food, gluten free | `PREVIEW_READY` | 7 | 35ms | PASS |
| 17 | chinese food, I am allergic to soy | `PREVIEW_READY` | 8 | 48ms | PASS |
| 18 | make it two | `CLARIFICATION` | 1 | 3ms | PASS |
| 19 | egg fried rice please | `REFUSED_SAFE_ALT` | 4 | 11ms | PASS |
| 20 | a dessert under 150 | `PREVIEW_READY` | 6 | 44ms | PASS |
| 21 | a vegetarian dinner without dairy under 350 | `PREVIEW_READY` | 7 | 38ms | PASS |
| 22 | chicken biryani for two | `PREVIEW_READY` | 7 | 35ms | PASS |
| 23 | jain food, gluten free | `PREVIEW_READY` | 7 | 66ms | PASS |
| 24 | chinese food, I am allergic to soy | `PREVIEW_READY` | 8 | 75ms | PASS |
| 25 | make it two | `CLARIFICATION` | 1 | 2ms | PASS |
| 26 | egg fried rice please | `REFUSED_SAFE_ALT` | 2 | 6ms | PASS |
| 27 | a dessert under 150 | `PREVIEW_READY` | 6 | 28ms | PASS |
| 28 | a vegetarian dinner without dairy under 350 | `PREVIEW_READY` | 7 | 62ms | PASS |
| 29 | chicken biryani for two | `PREVIEW_READY` | 8 | 84ms | PASS |
| 30 | jain food, gluten free | `PREVIEW_READY` | 7 | 38ms | PASS |
| 31 | chinese food, I am allergic to soy | `PREVIEW_READY` | 8 | 38ms | PASS |
| 32 | make it two | `CLARIFICATION` | 1 | 3ms | PASS |
| 33 | egg fried rice please | `REFUSED_SAFE_ALT` | 5 | 15ms | PASS |
| 34 | a dessert under 150 | `REFUSED_SAFE_ALT` | 2 | 9ms | PASS |
| 35 | a vegetarian dinner without dairy under 350 | `PREVIEW_READY` | 7 | 64ms | PASS |
| 36 | chicken biryani for two | `PREVIEW_READY` | 7 | 34ms | PASS |
| 37 | jain food, gluten free | `PREVIEW_READY` | 7 | 73ms | PASS |
| 38 | chinese food, I am allergic to soy | `PREVIEW_READY` | 8 | 39ms | PASS |
| 39 | make it two | `CLARIFICATION` | 1 | 3ms | PASS |
| 40 | egg fried rice please | `REFUSED_SAFE_ALT` | 6 | 42ms | PASS |
