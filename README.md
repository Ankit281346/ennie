# Twiggy Genie — AI-Powered Autonomous Food Commerce Platform

Twiggy Genie is an MCP-native autonomous food ordering platform built with **Next.js App Router**, **TypeScript**, **Tailwind CSS**, **Fastify**, **PostgreSQL + Prisma**, **Official TypeScript MCP SDK**, and **Vercel AI SDK**.

## Architecture Overview

See [ARCHITECTURE.md](file:///Users/ankitjaiswal/anti%20files/ARCHITECTURE.md) for system diagrams and security boundaries.

Three independently testable components:
1. **Twiggy Commerce API (`apps/api`, port `4000`)**: User auth, dietary & allergen profiles, delivery addresses, Haversine-based ETA (`prep_minutes + travel_time`), cart management, order lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`), and `POST /api/eval/token`.
2. **Twiggy Remote MCP Server (`packages/mcp` mounted at `http://localhost:4000/mcp`)**: Streamable HTTP MCP server with per-user Bearer JWT authentication and backend-enforced safety/confirmation guardrails.
3. **Genie AI Web Application (`apps/web`, port `3000`)**: Dark-mode 3-column conversational ordering UI with SSE streaming, visible MCP tool traces, dish recommendation cards, and live cart synchronization.

---

## Project Setup

### Prerequisites
- Node.js 22+ (tested on Node v26.14.0)
- PostgreSQL 16+

### 1. Install Dependencies
```bash
npm install
```

### 2. Environment Variables
Copy `.env.example` to `.env` and configure:
```bash
cp .env.example .env
```
Key variables:
- `DATABASE_URL`: PostgreSQL connection string
- `JWT_SECRET`: Strong secret for signing per-user Bearer tokens
- `API_PORT`: Commerce API & `/mcp` port (default `4000`)
- `NEXT_PUBLIC_API_URL`: Commerce API URL for web client (`http://localhost:4000`)
- `MCP_SERVER_URL`: Remote MCP endpoint (`http://localhost:4000/mcp`)
- `LLM_PROVIDER`: `auto`, `openai`, `anthropic`, or `google` (falls back to deterministic MCP engine if no API key is set)

### 3. Database Setup & Dataset Import
Seed the 120 restaurants (`R001`–`R120`) and 3,000 dishes (`D0001`–`D3000`) from `dataset/twiggy_genie_v1/`:
```bash
set -a && source .env && set +a
npm run db:generate
npm run db:push
npm run db:seed
```

### 4. Start All Services
Build and run both the Commerce API + `/mcp` server and the Next.js Genie Web App:
```bash
npm run build
npm run dev
```
- Genie Web App: `http://localhost:3000`
- Commerce API: `http://localhost:4000`
- Remote MCP Server: `http://localhost:4000/mcp`

---

## Creating an Evaluation Token

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanuts"],
    "city": "Bengaluru",
    "budget": 500
  }'
```
Returns `{ "token": "<jwt>" }`. Each call creates a fresh isolated user, delivery address, and empty cart.

---

## Connecting MCP Clients (MCP Inspector / Claude Desktop / Cursor)

### MCP Inspector
```bash
npx @modelcontextprotocol/inspector
```
- Transport Type: **Streamable HTTP**
- URL: `http://localhost:4000/mcp`
- Custom Header: `Authorization: Bearer <token-from-/api/eval/token>`

### Claude Desktop / Cursor (`mcpServers` config)
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:4000/mcp",
      "headers": {
        "Authorization": "Bearer <your-user-token>"
      }
    }
  }
}
```

### Available MCP Tools
1. `search_restaurants` — Search open restaurants in a city with cuisine, query, price band, and ETA filters
2. `get_menu` — Retrieve safety-annotated menu items for a restaurant (`R001`–`R120`)
3. `add_to_cart` — Add safe dishes to the authenticated user's cart (enforces open restaurant, diet, and allergens)
4. `view_cart` — Inspect current cart items, GST, delivery fee, total, and ETA
5. `preview_order` — Revalidate cart/safety/budget and issue a single-use, 5-minute `confirmationId` bound to `(userId, cartId, cartVersion, total)`
6. `place_order` — Atomically consume `confirmationId` and create order (enforces `highValueConfirmed: true` above ₹2,000)
7. `track_order` — Track live order lifecycle status & history
8. `cancel_order` — Cancel eligible orders

---

## Running Tests & Evaluations

### Unit, Integration & Adversarial Security Tests (Vitest)
```bash
set -a && source .env && set +a
npm test
```

### End-to-End Browser Tests (Playwright)
With API (`:4000`) and Web (`:3000`) running:
```bash
npx playwright test
```

### 40-Intent End-to-End Evaluation
```bash
set -a && source .env && set +a
npm run eval
```

#### Measured Evaluation Results (`dataset/twiggy_genie_v1/intents.json`, all 40 intents)
| Metric | Measured Value |
| --- | --- |
| Intents Evaluated | **40 / 40** |
| Task Success Rate | **100.0% (40/40)** |
| Dietary Violations | **0** |
| Allergen Violations | **0** |
| Budget Violations | **0** |
| Incorrect ETA Decisions | **0** |
| Unauthorized Order Placements | **0** |
| Average Tool Calls / Intent | **6.88** |
| Average Latency / Intent | **15 ms** (local MCP + deterministic engine) |
| Estimated Model Cost | **\$0.00** (deterministic MCP mode; configurable for OpenAI/Anthropic/Google) |

---

## Deployment URLs
- **Local Web UI:** `http://localhost:3000`
- **Local Commerce API:** `http://localhost:4000`
- **Local Remote MCP Endpoint:** `http://localhost:4000/mcp`
