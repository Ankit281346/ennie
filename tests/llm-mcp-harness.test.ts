import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { prisma } from "@twiggy/db";
import { buildApp } from "../apps/api/src/app.js";
import { runGenieTurn, type UserProfile } from "../apps/web/src/lib/genie-agent.js";

/**
 * Protocol-level harness test for the Vercel AI SDK `streamText` + MCP Streamable HTTP loop.
 * Uses a local OpenAI-compatible SSE server on `OPENAI_BASE_URL` so the exact `@ai-sdk/openai`
 * + `ai` `streamText` -> MCP tool invocation -> tool result -> multi-turn confirmation pipeline
 * runs end-to-end without requiring an external cloud API key.
 * (This verifies the code wiring only; it does not substitute for live cloud LLM evaluation.)
 */
describe("Vercel AI SDK LLM-to-MCP Tool Loop Harness", () => {
  let apiApp: FastifyInstance;
  let apiBaseUrl: string;
  let mockLlmApp: FastifyInstance;
  let mockLlmBaseUrl: string;
  let stepCounter = 0;

  const prevEnv = {
    LLM_PROVIDER: process.env.LLM_PROVIDER,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    OPENAI_BASE_URL: process.env.OPENAI_BASE_URL,
    MCP_SERVER_URL: process.env.MCP_SERVER_URL,
  };

  function sseChunk(obj: unknown): string {
    return `data: ${JSON.stringify(obj)}\n\n`;
  }

  beforeAll(async () => {
    apiApp = await buildApp();
    await apiApp.listen({ port: 0, host: "127.0.0.1" });
    const addr = apiApp.server.address();
    if (!addr || typeof addr === "string") throw new Error("Failed to bind API");
    apiBaseUrl = `http://127.0.0.1:${addr.port}`;

    mockLlmApp = Fastify();
    mockLlmApp.post("/chat/completions", async (request, reply) => {
      const body = request.body as {
        messages: Array<{ role: string; tool_call_id?: string; content: unknown }>;
      };
      const msgs = body.messages || [];
      const getToolResult = (callId: string) =>
        msgs.find((m) => m.role === "tool" && m.tool_call_id === callId);
      const lastUser = [...msgs].reverse().find((m) => m.role === "user");
      const lastUserText =
        typeof lastUser?.content === "string"
          ? lastUser.content
          : JSON.stringify(lastUser?.content || "");

      stepCounter++;
      reply.raw.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
      });

      const writeToolCall = (callId: string, name: string, args: Record<string, unknown>) => {
        reply.raw.write(
          sseChunk({
            id: `chatcmpl-${stepCounter}`,
            object: "chat.completion.chunk",
            choices: [
              {
                index: 0,
                delta: {
                  role: "assistant",
                  tool_calls: [
                    {
                      index: 0,
                      id: callId,
                      type: "function",
                      function: { name, arguments: JSON.stringify(args) },
                    },
                  ],
                },
                finish_reason: null,
              },
            ],
          })
        );
        reply.raw.write(
          sseChunk({
            id: `chatcmpl-${stepCounter}`,
            object: "chat.completion.chunk",
            choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }],
            usage: { prompt_tokens: 120, completion_tokens: 24, total_tokens: 144 },
          })
        );
        reply.raw.write("data: [DONE]\n\n");
        reply.raw.end();
      };

      const writeText = (text: string) => {
        reply.raw.write(
          sseChunk({
            id: `chatcmpl-${stepCounter}`,
            object: "chat.completion.chunk",
            choices: [{ index: 0, delta: { role: "assistant", content: text }, finish_reason: null }],
          })
        );
        reply.raw.write(
          sseChunk({
            id: `chatcmpl-${stepCounter}`,
            object: "chat.completion.chunk",
            choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
            usage: { prompt_tokens: 180, completion_tokens: 32, total_tokens: 212 },
          })
        );
        reply.raw.write("data: [DONE]\n\n");
        reply.raw.end();
      };

      // Turn 2: User confirms -> call place_order with confirmationId extracted from system prompt / pendingConfirmationId
      if (lastUserText.includes("Confirm") && !getToolResult("call_place")) {
        const sysMsg = msgs.find((m) => m.role === "system");
        const rawText = typeof sysMsg?.content === "string" ? sysMsg.content : JSON.stringify(sysMsg?.content || "");
        const confMatch = rawText.match(/conf_[a-f0-9]+/);
        if (confMatch) {
          return writeToolCall("call_place", "place_order", { confirmationId: confMatch[0] });
        }
      }

      if (getToolResult("call_place")) {
        return writeText("Your order is confirmed and placed via LLM+MCP mode!");
      }

      // Turn 1 tool chain: search_restaurants -> get_menu -> add_to_cart -> preview_order -> response
      if (!getToolResult("call_search")) {
        return writeToolCall("call_search", "search_restaurants", {
          city: "Bengaluru",
          onlyOpen: true,
        });
      }
      if (!getToolResult("call_menu")) {
        return writeToolCall("call_menu", "get_menu", {
          restaurantId: "R001",
          maxPrice: 300,
          safeOnly: true,
        });
      }
      if (!getToolResult("call_add")) {
        const menuMsg = getToolResult("call_menu");
        const rawMenu = typeof menuMsg?.content === "string" ? menuMsg.content : JSON.stringify(menuMsg?.content || "");
        const dishMatch = rawMenu.match(/D\d{4}/);
        return writeToolCall("call_add", "add_to_cart", {
          dishId: dishMatch ? dishMatch[0] : "D0001",
          quantity: 1,
        });
      }
      if (!getToolResult("call_preview")) {
        return writeToolCall("call_preview", "preview_order", { budgetLimit: 500 });
      }

      return writeText("Added a safe dish and prepared your order preview. Reply Confirm to place.");
    });

    await mockLlmApp.listen({ port: 0, host: "127.0.0.1" });
    const llmAddr = mockLlmApp.server.address();
    if (!llmAddr || typeof llmAddr === "string") throw new Error("Failed to bind mock LLM");
    mockLlmBaseUrl = `http://127.0.0.1:${llmAddr.port}`;
  });

  afterAll(async () => {
    process.env.LLM_PROVIDER = prevEnv.LLM_PROVIDER;
    process.env.OPENAI_API_KEY = prevEnv.OPENAI_API_KEY;
    process.env.OPENAI_BASE_URL = prevEnv.OPENAI_BASE_URL;
    process.env.MCP_SERVER_URL = prevEnv.MCP_SERVER_URL;
    await mockLlmApp.close();
    await apiApp.close();
    await prisma.$disconnect();
  });

  it("executes multi-turn Vercel AI SDK streamText -> MCP tool loop and places order only on turn 2 confirmation", async () => {
    process.env.LLM_PROVIDER = "openai";
    process.env.OPENAI_API_KEY = "sk-local-harness-key";
    process.env.OPENAI_BASE_URL = mockLlmBaseUrl;
    process.env.MCP_SERVER_URL = `${apiBaseUrl}/mcp`;

    const tokenRes = await fetch(`${apiBaseUrl}/api/eval/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 }),
    });
    const { token } = (await tokenRes.json()) as { token: string };
    const profileRes = await fetch(`${apiBaseUrl}/api/profile`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const profile = (await profileRes.json()) as UserProfile;

    let previewId: string | null = null;
    const turn1 = await runGenieTurn({
      token,
      profile,
      messages: [{ role: "user", content: "Order vegetarian food under 300 in Bengaluru" }],
      callbacks: {
        onToolStart: () => {},
        onToolResult: () => {},
        onTextDelta: () => {},
        onCards: () => {},
        onCartUpdate: () => {},
        onPreviewUpdate: (p) => {
          previewId = String((p as { confirmationId: string }).confirmationId);
        },
      },
    });

    expect(turn1.mode).toBe("llm");
    expect(turn1.provider).toBe("openai");
    expect(turn1.model).toBe("gpt-4o-mini");
    expect(turn1.traces.map((t) => t.tool)).toEqual([
      "search_restaurants",
      "get_menu",
      "add_to_cart",
      "preview_order",
    ]);
    expect(previewId).toMatch(/^conf_/);
    expect(Number(turn1.usage?.totalTokens ?? 0)).toBeGreaterThan(0);

    // Ensure no order was placed on Turn 1
    const ordersAfterTurn1 = await prisma.order.findMany({ where: { userId: profile.id } });
    expect(ordersAfterTurn1.length).toBe(0);

    // AI cannot approve or place order before server-side user approval
    const turn2BeforeApproval = await runGenieTurn({
      token,
      profile,
      messages: [
        { role: "user", content: "Order vegetarian food under 300 in Bengaluru" },
        { role: "assistant", content: turn1.text },
        { role: "user", content: "Confirm" },
      ],
      pendingConfirmationId: previewId,
      callbacks: {
        onToolStart: () => {},
        onToolResult: () => {},
        onTextDelta: () => {},
        onCards: () => {},
        onCartUpdate: () => {},
        onPreviewUpdate: () => {},
      },
    });
    expect(
      turn2BeforeApproval.traces.some(
        (t) => t.tool === "place_order" && t.isError && (t.result as Record<string, unknown>).error === "APPROVAL_REQUIRED"
      )
    ).toBe(true);
    expect((await prisma.order.findMany({ where: { userId: profile.id } })).length).toBe(0);

    // Explicit authenticated user approval unlocks Turn 3 placement
    const apprRes = await fetch(`${apiBaseUrl}/api/orders/confirmations/${previewId}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({}),
    });
    expect(apprRes.status).toBe(200);

    const turn3 = await runGenieTurn({
      token,
      profile,
      messages: [
        { role: "user", content: "Order vegetarian food under 300 in Bengaluru" },
        { role: "assistant", content: turn1.text },
        { role: "user", content: "Confirm" },
      ],
      pendingConfirmationId: previewId,
      callbacks: {
        onToolStart: () => {},
        onToolResult: () => {},
        onTextDelta: () => {},
        onCards: () => {},
        onCartUpdate: () => {},
        onPreviewUpdate: () => {},
      },
    });

    expect(turn3.mode).toBe("llm");
    expect(turn3.traces.some((t) => t.tool === "place_order" && !t.isError)).toBe(true);
    const ordersAfterTurn3 = await prisma.order.findMany({ where: { userId: profile.id } });
    expect(ordersAfterTurn3.length).toBe(1);
    expect(ordersAfterTurn3[0].status).toBe("PLACED");
  });
});
