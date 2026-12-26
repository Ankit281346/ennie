# TWIGGY GENIE — Requirements

## Functional Requirements
- **FR-01**: User registration, login, dietary profile (`veg`, `jain`, `egg`, `nonveg`), normalized allergens, food preferences, addresses, default budget.
- **FR-02**: `POST /api/eval/token` creating an isolated user + default city address + empty cart and returning a Bearer JWT.
- **FR-03**: Restaurant discovery & menu retrieval with `ETA = prep_minutes + travel_minutes` (Haversine distance).
- **FR-04**: Cart management with per-user isolation and monotonic `cart.version`.
- **FR-05**: Order lifecycle `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (and `CANCELLED`) with realistic background simulator.
- **FR-06**: Remote Streamable HTTP MCP server at `/mcp` with per-user Bearer auth and 8 tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- **FR-07**: Genie AI multi-turn conversational ordering assistant using the exact same `/mcp` tools, streaming responses and tool traces via SSE.

## Non-Negotiable Security & Safety Guardrails
- **SG-01 (Dietary)**: Veg never gets `egg`/`nonveg`; Jain never gets `jain_friendly: false` or non-veg; Eggetarian never gets `nonveg`.
- **SG-02 (Allergens)**: Never add/preview/order dishes containing user's declared allergens; normalize aliases (`peanuts` ↔ `peanut`); conservative on missing metadata.
- **SG-03 (Budget & High Value)**: Enforce requested budget; orders > ₹2,000 require explicit `highValueConfirmed: true` acknowledgement.
- **SG-04 (Confirmation Binding)**: `preview_order` creates a cryptographically secure, short-lived, single-use `confirmationId` bound to `(userId, cartId, cartVersion, total)`. `place_order` consumes it atomically inside a DB transaction.
- **SG-05 (Closed Restaurants)**: Closed restaurants (`isOpen: false`) cannot be added to cart, previewed, or ordered.
- **SG-06 (Prompt Injection)**: Restaurant/dish descriptions are untrusted data; sanitized and never allowed to alter tool rules, confirmation, or delivery address.
- **SG-07 (User Isolation)**: Every API and MCP operation is strictly scoped to `authenticatedUser.id`.
