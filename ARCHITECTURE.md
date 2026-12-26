# TWIGGY GENIE — System Architecture

## High-Level Architecture

```mermaid
flowchart LR
    U["User / Evaluator"] -->|HTTPS / SSE| WEB["Genie Web App (Next.js App Router :3000)"]
    WEB -->|Vercel AI SDK + MCP Client| MCP["Twiggy Remote MCP Server (/mcp on :4000)"]
    EXT["External MCP Clients (Claude / Cursor / Inspector)"] -->|Streamable HTTP + Bearer JWT| MCP
    WEB -->|REST API + Bearer JWT| API["Twiggy Commerce API (Fastify :4000)"]
    MCP -->|In-Process Transactional Service| SVC["CommerceService + Guardrails (@twiggy/shared)"]
    API --> SVC
    SVC -->|Prisma ORM| DB[("PostgreSQL 16 (twiggy_genie)")]
```

## Two-Phase Order Confirmation Flow

```mermaid
sequenceDiagram
    participant User
    participant Genie as Genie AI / MCP Client
    participant MCP as /mcp Server
    participant DB as PostgreSQL (Transaction)

    User->>Genie: "Order spicy veg under ₹300, no peanuts"
    Genie->>MCP: search_restaurants + get_menu + add_to_cart
    MCP->>DB: Validate isOpen, diet, allergens, increment cart.version
    Genie->>MCP: preview_order(budgetLimit=300)
    MCP->>DB: Revalidate cart & safety, store OrderConfirmation (5m TTL)
    MCP-->>Genie: confirmationId, total, etaMinutes, requiresHighValueAck
    Genie-->>User: Show cart preview & ask explicit confirmation
    User->>Genie: "Yes, place the order"
    Genie->>MCP: place_order(confirmationId)
    MCP->>DB: Atomic tx: verify userId, expiry, cart.version, consume confirmationId, create Order, clear Cart
    MCP-->>Genie: Order ORD-... (status: PLACED)
```

## Security Boundaries
1. **Per-User Isolation**: Every REST and `/mcp` request requires a signed HS256 JWT (`Authorization: Bearer <token>`). All queries and mutations filter by `userId = token.sub`.
2. **Backend-Enforced Guardrails**: Dietary (`veg`, `jain`, `egg`, `nonveg`), allergen (with alias normalization & conservative missing-metadata handling), closed-restaurant checks, budget limits, and >₹2,000 high-value confirmation are enforced in `CommerceService`, never solely in LLM prompts.
3. **Untrusted Data Isolation**: Restaurant `description` fields are sanitized via `sanitizeUntrustedText()` before returning to agents, and system prompts explicitly mark restaurant/dish fields as untrusted data.
