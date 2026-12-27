# TWIGGY GENIE — System Architecture

## High-Level Architecture

```mermaid
flowchart LR
    U["User / Evaluator"] -->|HTTPS / SSE| WEB["Genie Web App (Next.js App Router :3000)"]
    WEB -->|Vercel AI SDK + MCP Client| MCP["Twiggy Remote MCP Server (/mcp on :4000)"]
    EXT["External MCP Clients (Claude / Cursor / Inspector)"] -->|Streamable HTTP + Bearer JWT| MCP
    WEB -->|HttpOnly Cookie + CSRF REST| API["Twiggy Commerce API (Fastify :4000)"]
    MCP -->|In-Process Transactional Service| SVC["CommerceService + Guardrails (@twiggy/shared)"]
    API --> SVC
    SVC -->|Prisma ORM| DB[("PostgreSQL 16 (twiggy_genie)")]
```

## Two-Phase Order Confirmation Lifecycle

```mermaid
sequenceDiagram
    participant User
    participant Genie as Genie AI / Web Chat
    participant MCP as /mcp Server
    participant DB as PostgreSQL (Transaction)

    User->>Genie: "Order spicy veg under ₹300, no peanuts"
    Genie->>MCP: search_restaurants + get_menu + add_to_cart
    MCP->>DB: Validate isOpen, diet, allergens, increment cart.version
    Genie->>MCP: preview_order(budgetLimit=300)
    MCP->>DB: Revalidate cart & safety, store OrderConfirmation (5m TTL)
    MCP-->>Genie: confirmationId, total, etaMinutes, requiresHighValueAck
    Genie-->>User: Show cart preview & ask explicit confirmation
    alt Browser Session (Cookie + CSRF)
        User->>Genie: Types "yes" in chat OR clicks Approve Order
        Genie->>DB: Record server-side approvedAt on OrderConfirmation
    else External MCP Client (Bearer JWT, default requiresApproval=false)
        Note over MCP,DB: preview_order sets approvalStatus=CONFIRMED_VIA_PREVIEW
    end
    Genie->>MCP: place_order(confirmationId)
    MCP->>DB: Atomic updateMany (consumedAt=null), verify userId, expiry, cart.version, create Order, clear Cart
    MCP-->>Genie: Order ORD-... (status: PLACED)
```

---

## Data Model (PostgreSQL + Prisma)

Defined in [`packages/db/prisma/schema.prisma`](packages/db/prisma/schema.prisma):

- **Enums**:
  - `DietType`: `veg`, `jain`, `egg`, `nonveg` (`eggetarian` accepted at API boundaries via `DietInputSchema` and normalized to `egg`)
  - `OrderStatus`: `PLACED`, `ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`, `CANCELLED`
- **Identity & Sessions**:
  - `User` (`id`, `email`, `passwordHash` via `scrypt`, `diet`, `allergens[]`, `foodPreferences[]`, `defaultBudget`, `isEvalUser`)
  - `UserSession` (`id`, `userId`, `csrfToken`, `expiresAt`, `revokedAt`) — backs both JWT `jti` validation and server-side logout revocation
  - `Address` (`id`, `userId`, `city`, `street`, `lat`, `lng`, `isDefault`) — coordinates strictly validated against the 6 supported cities
- **Catalog (Seeded from `dataset/twiggy_genie_v1/`)**:
  - `Restaurant` (`id`, `name`, `city`, `cuisine`, `description`, `lat`, `lng`, `rating`, `openHours`, `isOpen`, `priceBand`)
  - `Dish` (`id`, `restaurantId`, `name`, `vegType`, `jainFriendly`, `spiceLevel`, `allergens[]`, `price`, `prepMinutes`, `rating`)
- **Cart, Group Orders & Atomic Checkout**:
  - `Cart` (`id`, `userId`, `restaurantId`, `version`) — optimistic concurrency counter incremented on every cart mutation
  - `CartItem` (`cartId`, `dishId`, `quantity`)
  - `GroupOrder` (`id`, `code`, `hostUserId`, `restaurantId`, `status`, `expiresAt`) — shareable PostgreSQL group basket bound to a single open kitchen and the host's safety profile
  - `GroupOrderItem` (`groupOrderId`, `dishId`, `guestName`, `quantity`) — guest additions validated against host diet & allergen guardrails before persistence
  - `OrderConfirmation` (`id`, `userId`, `cartId`, `restaurantId`, `cartVersion`, `total`, `etaMinutes`, `requiresHighValueAck`, `requireExplicitApproval`, `approvedAt`, `highValueApproved`, `expiresAt`, `consumedAt`)
- **Orders & Chat Persistence**:
  - `Order`, `OrderItem`, `OrderStatusEvent` — immutable price/address snapshot and status progression timeline
  - `Conversation`, `Message` (`role`, `content`, `toolTracesJson`) — persists multi-turn chat threads and tool traces

---

## Security Boundaries
1. **Per-User Isolation**: Every REST and `/mcp` request requires an authenticated `UserSession` (via `HttpOnly` + `SameSite=Lax` cookie + `X-CSRF-Token` for browsers, or `Authorization: Bearer <jwt>` for API/MCP clients). `JWT_SECRET` fails closed in `NODE_ENV=production` if unset or left at the dev default.
2. **Backend-Enforced Guardrails**: Dietary (`veg`, `jain`, `egg`/`eggetarian`, `nonveg`), allergen alias normalization & conservative missing-metadata checks, closed-restaurant blocking, supported-city ETA math (`calculateEta`), budget limits, and >₹2,000 confirmation are enforced inside `CommerceService`.
3. **Untrusted Data Isolation**: Vendor names and descriptions (`R007`–`R118` injections) are stripped via `sanitizeUntrustedText()`, tagged `trustLevel: "UNTRUSTED_VENDOR_DATA"`, and never allowed to alter tool rules, addresses, or approval state.

---

## Architectural Trade-Offs

| Decision | Trade-Off | Rationale |
| --- | --- | --- |
| **In-process Fastify + MCP (`CommerceService`)** | Couples API & `/mcp` scaling to one Node service vs independent microservices | Shares PostgreSQL transactions cleanly and prevents business-rule drift between REST and MCP paths. |
| **In-memory `setTimeout` status simulator** | Active progression timers are lost if the Node process restarts or sleeps on serverless hosts | Lightweight and zero-dependency for single-node always-on hosting; production scale would move to BullMQ / PG-backed workers. |
| **Two-mode preview confirmation (`CONFIRMED_VIA_PREVIEW` vs explicit `APPROVED`)** | External Bearer MCP clients can call `place_order` after default `preview_order`, whereas browser sessions enforce `APPROVED` (`approvedAt`) | Preserves plug-and-play MCP client ergonomics while blocking browser prompt-injection / UI spoofing; typing `"yes"` in `/api/chat` triggers server-side approval only for genuine authenticated user turns. |
| **Rule-based deterministic fallback when no LLM key is set** | Lower language flexibility (~$0 cost heuristic) compared to a live LLM | Allows zero-cost local regression testing and CI evaluation without API credentials; kept strictly labeled `"deterministic"` so it never masquerades as real LLM performance. |
| **Normalized `egg` DB enum with `eggetarian` input mapping** | Keeps existing Prisma enum unaltered while accepting contract string `"eggetarian"` | Avoids destructive DB enum migrations while keeping `/api/eval/token`, registration, and profile APIs 100% compatible. |
