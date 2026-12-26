# TWIGGY GENIE — Implementation Roadmap

- **Phase 1: Dataset & Database Schema** — Inspect dataset, design Prisma schema (`packages/db`), push to PostgreSQL, seed 120 restaurants & 3,000 dishes.
- **Phase 2: Commerce API & Guardrails** — Implement `apps/api` Fastify server, auth, `POST /api/eval/token`, ETA, dietary/allergen checks, cart, and transactional order confirmation.
- **Phase 3: Remote MCP Server (`/mcp`)** — Implement `packages/mcp` with `@modelcontextprotocol/sdk` Streamable HTTP transport, per-user Bearer auth, and all 8 typed tools.
- **Phase 4: Genie AI Agent & Web UI** — Implement `apps/web` Next.js App Router, Vercel AI SDK + SSE streaming, MCP client, 3-column dark UI (sidebar, chat + tool traces + cards, live cart).
- **Phase 5: Testing, Adversarial Security & Evaluation** — Vitest unit/integration/security tests, Playwright E2E browser tests, 25+ intent evaluation runner, CodeRabbit review.
- **Phase 6: Documentation & Final Verification** — `README.md`, `ARCHITECTURE.md`, `.env.example`, full verification run.
