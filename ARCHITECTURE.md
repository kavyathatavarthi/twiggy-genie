# Twiggy Genie — System Architecture (`ARCHITECTURE.md`)

## High-Level Component Diagram

```mermaid
flowchart TD
    UI["React + Vite + Tailwind Web App\n(Chat, Explorer, Live Cart, SSE Orders)"]
    EXT["External AI Assistants / MCP Inspector\n(Authorization: Bearer <token>)"]
    API["Express API Server\n(/api/auth, /api/eval/token, /api/restaurants,\n/api/cart, /api/orders, /api/agent/*)"]
    MCP["Official MCP Server\nStreamable HTTP @ /mcp\n(EXACT 8 Tools)"]
    AGENT["Genie AI Agent\n(Intent Parser + Multi-Turn State Machine\n+ McpToolBridge)"]
    COMMERCE["Unified Commerce Service\n(Search, Menu, Cart, ETA, Preview,\nPlace, Track, Cancel)"]
    GUARD["Deterministic Backend Guardrails\n(Allergen, Diet/Jain, Budget/₹2000,\nPrompt-Injection Sanitizer)"]
    SIM["Order Lifecycle Simulator\n(PLACED → ACCEPTED → PREPARING →\nOUT_FOR_DELIVERY → DELIVERED + SSE)"]
    DB[("Prisma ORM + SQLite/PostgreSQL\n120 Restaurants • 3,000 Dishes")]

    UI -->|REST + SSE| API
    EXT -->|MCP Streamable HTTP| MCP
    API --> AGENT
    AGENT -->|Same MCP Tool Logic| COMMERCE
    MCP -->|Same MCP Tool Logic| COMMERCE
    API --> COMMERCE
    COMMERCE --> GUARD
    COMMERCE --> DB
    SIM --> DB
    SIM -->|User-Scoped SSE| API
```

## Single Source of Truth Principle

All three interfaces — **REST Commerce API**, **MCP Server (`/mcp`)**, and **Genie AI Agent** — call the exact same `commerceService.ts` and `guardrails.ts` functions. No business rule, pricing logic, or safety check is duplicated.

## Confirmation ID Lifecycle (Security-Critical)

```mermaid
stateDiagram-v2
    [*] --> ACTIVE: preview_order()\n(crypto ID, snapshot hash, TTL=10m)
    ACTIVE --> INVALIDATED: Cart modified / new preview
    ACTIVE --> EXPIRED: TTL elapsed
    ACTIVE --> CONSUMED: place_order()\n(atomic conditional UPDATE + TX)
    INVALIDATED --> [*]
    EXPIRED --> [*]
    CONSUMED --> [*]
```

Before `place_order` succeeds, a single ACID database transaction verifies:
1. Confirmation ID exists and belongs to the authenticated user (`userId`).
2. Status is `ACTIVE` and unexpired.
3. If `total_amount > ₹2,000`, `reauth_approved === true`.
4. Current cart snapshot hash matches the preview snapshot hash exactly.
5. Restaurant is still open (`isOpen === true`).
6. Every dish is still available and passes allergen & dietary guardrails.
7. Atomic `updateMany({ where: { id, userId, status: 'ACTIVE' }, data: { status: 'CONSUMED' } })` guarantees exactly-once placement under concurrent requests.

## Order State Machine

`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`

- Cancellation (`CANCELLED`) is allowed only from `PLACED` or `ACCEPTED`.
- Every transition is persisted in `OrderEvent` and pushed via user-scoped SSE (`/api/orders/stream`).

## Guardrail Architecture

- **Allergens:** Normalized aliases (`peanuts` → `peanut`, `milk` → `dairy`, `prawns` → `shellfish`, etc.). Checked in search, `add_to_cart`, `preview_order`, and `place_order`. Missing allergen data fails closed.
- **Diet & Jain:** Supports `veg`, `jain`, `eggetarian`, `nonveg`. Jain requires `jainFriendly === true && vegType === 'veg'`. Never equates veg with Jain.
- **Budget & ₹2,000 Reauthorization:** Server-side prices only. Totals above ₹2,000 require explicit renewed authorization before `place_order`.
- **Prompt Injection Defense:** All restaurant/dish text is treated as untrusted data. Known instruction payloads (including the 8 planted descriptions in v1 dataset) are sanitized and flagged. Tool boundaries prevent untrusted text from invoking actions or altering delivery addresses.

## Authentication & User Isolation

- Passwords hashed with `bcryptjs`.
- Signed JWT access tokens stored hashed (`SHA-256`) in `UserSession` with expiration.
- `POST /api/eval/token` creates a **brand-new persisted user** on every valid request.
- Every REST, MCP, and SSE handler derives `userId` strictly from the verified Bearer token, never from request arguments.

