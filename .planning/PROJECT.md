# TWIGGY GENIE — Project Definition

## Vision
An AI-powered, MCP-native autonomous food commerce platform built for the India AI Open (Round 2, AI Engineer Build).

## Core Components
1. **Twiggy Commerce API (`apps/api`, port 4000)**: Fastify + TypeScript + PostgreSQL + Prisma ORM. Handles user auth, dietary/allergen profiles, delivery addresses, restaurant/menu discovery, ETA calculation, cart management, order lifecycle simulation, and `POST /api/eval/token`.
2. **Twiggy Remote MCP Server (`packages/mcp` mounted at `/mcp`)**: Official `@modelcontextprotocol/sdk` Streamable HTTP server authenticated per-user via Bearer token, exposing the 8 typed MCP tools with backend-enforced safety and confirmation guardrails.
3. **Genie AI Web Application (`apps/web`, port 3000)**: Next.js App Router + Tailwind CSS + shadcn/ui + Vercel AI SDK (configurable OpenAI/Anthropic/Google provider + deterministic fallback when no key is set) + SSE streaming + live cart & tool trace UI.

## Dataset Truth
- Source: `dataset/twiggy_genie_v1/` (120 restaurants `R001`–`R120` across 6 cities, 3,000 dishes `D0001`–`D3000`, 40 sample intents).
- 9 closed restaurants (`is_open: false`) must never accept orders.
- 6 restaurants contain prompt-injection strings in `description` (`R023`, `R041`, `R058`, `R096`, `R111`, `R118`).
