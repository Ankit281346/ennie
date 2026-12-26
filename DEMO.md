# Twiggy Genie — 3-Minute Hackathon Demonstration Script

## Setup Before Presenting (30 seconds before going live)
1. Ensure PostgreSQL 16 is running and seeded (`120` restaurants, `3,000` dishes).
2. Start backend + web servers cleanly:
   ```bash
   set -a && source .env && set +a
   npm run build
   npm run start --workspace=@twiggy/api &
   npm run start --workspace=@twiggy/web &
   ```
3. Open `http://localhost:3000` in the browser (`1280×800`).
4. Optional (for live cloud LLM mode): set `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `GOOGLE_GENERATIVE_AI_API_KEY` in `.env` before starting; the left sidebar explicitly displays `LLM Mode (<provider>)` vs `Deterministic MCP Engine`.

---

## Live 3-Minute Walkthrough

### [0:00 – 0:25] 1. Isolated Profile Onboarding (`/api/auth/eval-session`)
- Select **Quick Profile**: Diet = `Vegetarian`, City = `Bengaluru`, Allergens = `peanut`, Budget = `500`.
- Highlight the green `veg` badge and red `no peanut` allergen guardrails in the bottom-left profile card.
- **Talking point**: Browser sessions use PostgreSQL-backed `HttpOnly`, `SameSite=Lax` cookies with `X-CSRF-Token` protection (zero JWT in `localStorage`), while external MCP clients use per-user Bearer tokens from `POST /api/eval/token` against `POST /mcp`.

### [0:25 – 0:55] 2. Complex Natural-Language Request + Restaurant & Dish Discovery
- Enter prompt:
  > `Order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian`
- Expand **MCP Tool Trace** to show real Streamable HTTP calls: `view_cart` → `search_restaurants` → `get_menu(safeOnly: true, minSpice: 3)` → `add_to_cart` → `preview_order`.
- Point out the Haversine ETA badge, veg safety indicator, and `Order Preview Ready` banner with cryptographic `conf_...` ID.

### [0:55 – 1:25] 3. Unsafe Dish Rejection (Backend-Enforced Guardrail)
- Enter prompt:
  > `Actually, add chicken biryani too`
- Genie rejects the request (`veg` diet conflict) and returns verified safe alternatives without mutating the cart.
- **Talking point**: Even if an LLM or MCP client tries `add_to_cart` directly with a peanut/non-veg/non-Jain/closed-restaurant dish ID, Fastify + Prisma rejects it with `SAFETY_VIOLATION` or `RESTAURANT_CLOSED`.

### [1:25 – 1:55] 4. Multi-Turn Substitution & Live Cart Updates
- Enter prompt:
  > `Swap for something less spicy`
- Genie queries `get_menu(maxSpice: 2, safeOnly: true)`, replaces the cart item atomically, increments `cart.version`, and regenerates a fresh `confirmationId`.
- Follow up with:
  > `Make it two`
- Point out the immediate live **Right Sidebar Cart** update (`Qty: 2`, updated GST, delivery fee, and total).

### [1:55 – 2:30] 5. Explicit Two-Step Order Approval & Atomic Placement
- In the Live Cart preview card (showing `PENDING APPROVAL`), click **Approve Order** (`POST /api/orders/confirmations/:id/approve`), verify the status switches to `APPROVED`, then click **Confirm & Place Order**.
- Explain the hardened confirmation security boundary:
  - `preview_order` binds `confirmationId` to `(userId, cartId, cartVersion, total)` with `approvedAt = null` and a 5-minute TTL.
  - `place_order` rejects unapproved confirmations (`APPROVAL_REQUIRED`) so AI chat statements like "user confirmed" can never approve an order.
  - Approved confirmations are consumed atomically inside a PostgreSQL transaction (`requiresHighValueAck` + `highValueApproved` enforced > ₹2,000), preventing replays, post-preview tampering, and concurrent double-orders.

### [2:30 – 3:00] 6. Live Order Tracking & Judge Q&A Readiness
- Observe `ORD-...` appear in **Order History** with status `PLACED` (progressing automatically through `ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
- Type:
  > `Where is my order ORD-...`
- Genie invokes `track_order` on `/mcp` and reports live status + ETA.

---

## Key Architecture Decisions Judges Ask About
1. **Why enforce dietary, allergen, budget, and confirmation checks in the backend instead of the prompt?** Prompts can be jailbroken or misled by untrusted restaurant descriptions (`R007`–`R118` prompt injections); backend transactions guarantee zero unsafe or unconfirmed orders even under malicious MCP clients.
2. **Why invalidate `confirmationId` on `cart.version` change?** Prevents TOCTOU attacks where an item or quantity changes between user approval and checkout.
3. **Why wrap `confirmationId` consumption in an atomic SQL `updateMany` (`consumedAt: null`)?** Eliminates race conditions when concurrent `place_order` requests arrive simultaneously (verified 1 success / 4 rejections in concurrency tests).
