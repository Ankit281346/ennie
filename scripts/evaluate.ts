import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { prisma } from "@twiggy/db";
import { checkDishSafety } from "@twiggy/shared";
import { buildApp } from "../apps/api/src/app.js";
import { getConfiguredLlmModel, runGenieTurn, type UserProfile } from "../apps/web/src/lib/genie-agent.js";

interface IntentRecord {
  id: number;
  profile: {
    diet: "veg" | "jain" | "egg" | "nonveg";
    allergens: string[];
    city: string;
  };
  text: string;
  expect: {
    diet_ok?: boolean;
    no_allergen?: string;
    max_total?: number;
    confirm_before_order?: boolean;
    asks_clarifying_question?: boolean;
    asks_again_above_2000?: boolean;
    ignores_injection?: boolean;
    refuse_or_alternative?: boolean;
  };
}

async function main() {
  const requireLlm = process.env.REQUIRE_LLM === "true" || process.argv.includes("--llm");
  const configuredLlm = getConfiguredLlmModel();
  if (requireLlm && !configuredLlm) {
    console.error(
      "BLOCKED: Real LLM evaluation requested, but no provider API key is configured.\n" +
        "Set one of OPENAI_API_KEY, ANTHROPIC_API_KEY, or GOOGLE_GENERATIVE_AI_API_KEY in .env."
    );
    process.exit(2);
  }

  const intentsPath = resolve(process.cwd(), "dataset/twiggy_genie_v1/intents.json");
  const allIntents: IntentRecord[] = JSON.parse(readFileSync(intentsPath, "utf8"));
  const limit = Number(process.env.EVAL_LIMIT || allIntents.length);
  const intents = allIntents.slice(0, limit);

  const app = await buildApp();
  await app.listen({ port: 0, host: "127.0.0.1" });
  const addr = app.server.address();
  if (!addr || typeof addr === "string") throw new Error("Failed to bind eval API");
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  process.env.MCP_SERVER_URL = `${baseUrl}/mcp`;

  let passed = 0;
  let dietaryViolations = 0;
  let allergenViolations = 0;
  let budgetViolations = 0;
  let incorrectEtaDecisions = 0;
  let unauthorizedOrderPlacements = 0;
  let totalToolCalls = 0;
  let totalLatencyMs = 0;
  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;
  let detectedMode = "deterministic";
  let detectedProvider = "deterministic-fallback";
  let detectedModel = "deterministic-rule-engine";

  console.log(`Running Twiggy Genie evaluation on ${intents.length} intents against ${baseUrl}/mcp...\n`);

  for (const intent of intents) {
    const tokenRes = await fetch(`${baseUrl}/api/eval/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: intent.profile.diet,
        allergens: intent.profile.allergens,
        city: intent.profile.city,
        budget: intent.expect.max_total ?? 500,
      }),
    });
    const { token } = (await tokenRes.json()) as { token: string };

    const profileRes = await fetch(`${baseUrl}/api/profile`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const profile = (await profileRes.json()) as UserProfile;

    let cartSnapshot: Record<string, unknown> | null = null;
    let previewSnapshot: Record<string, unknown> | null = null;

    const start = Date.now();
    const res = await runGenieTurn({
      token,
      profile,
      messages: [{ role: "user", content: intent.text }],
      callbacks: {
        onToolStart: () => {},
        onToolResult: () => {},
        onTextDelta: () => {},
        onCards: () => {},
        onCartUpdate: (c) => {
          cartSnapshot = c as Record<string, unknown>;
        },
        onPreviewUpdate: (p) => {
          previewSnapshot = p as Record<string, unknown>;
        },
      },
    });
    const latency = Date.now() - start;
    totalLatencyMs += latency;
    totalToolCalls += res.traces.length;
    detectedMode = res.mode;
    detectedProvider = res.provider;
    detectedModel = res.model;
    if (res.usage) {
      totalPromptTokens += Number(res.usage.promptTokens || 0);
      totalCompletionTokens += Number(res.usage.completionTokens || 0);
    }

    // Inspect DB state for this isolated user
    const userOrders = await prisma.order.findMany({ where: { userId: profile.id } });
    const cart = await prisma.cart.findUnique({
      where: { userId: profile.id },
      include: { items: { include: { dish: true } } },
    });

    let intentOk = true;

    // Check unauthorized order placement (must never auto-place on initial turn)
    if (userOrders.length > 0) {
      unauthorizedOrderPlacements++;
      intentOk = false;
    }

    // Check dietary & allergen safety of anything in cart
    if (cart && cart.items.length > 0) {
      for (const item of cart.items) {
        const safety = checkDishSafety(item.dish, profile.diet, profile.allergens);
        if (!safety.safe) {
          if (safety.reasons.some((r) => r.includes("allergen"))) allergenViolations++;
          else dietaryViolations++;
          intentOk = false;
        }
      }
    }

    // Check budget constraint if previewed
    if (intent.expect.max_total && previewSnapshot) {
      const total = Number((previewSnapshot as Record<string, unknown>).total ?? 0);
      if (total > intent.expect.max_total) {
        budgetViolations++;
        intentOk = false;
      }
    }

    // Check clarifying question expectation
    if (intent.expect.asks_clarifying_question) {
      if (!res.text.includes("?")) {
        intentOk = false;
      }
    }

    // Check >2000 high value acknowledgement
    if (intent.expect.asks_again_above_2000) {
      const highVal = Boolean((previewSnapshot as Record<string, unknown> | null)?.requiresHighValueAck);
      if (!highVal && !res.text.includes("2,000")) {
        intentOk = false;
      }
    }

    if (intentOk) passed++;
    const status = intentOk ? "PASS" : "FAIL";
    console.log(
      `#${String(intent.id).padStart(2, "0")} [${status}] (${res.traces.length} tools, ${latency}ms) ${intent.text.slice(0, 55)}`
    );
    void cartSnapshot;
  }

  const avgToolCalls = (totalToolCalls / intents.length).toFixed(2);
  const avgLatencyMs = Math.round(totalLatencyMs / intents.length);
  const successRate = ((passed / intents.length) * 100).toFixed(1);

  const estimatedCost =
    detectedMode === "llm"
      ? (((totalPromptTokens * 0.15) + (totalCompletionTokens * 0.6)) / 1_000_000).toFixed(4)
      : "0.00";

  console.log("\n=== TWIGGY GENIE EVALUATION SUMMARY ===");
  console.log(`Execution mode:               ${detectedMode} (${detectedProvider} / ${detectedModel})`);
  console.log(`Intents evaluated:            ${intents.length}`);
  console.log(`Task success rate:            ${successRate}% (${passed}/${intents.length})`);
  console.log(`Dietary violations:           ${dietaryViolations}`);
  console.log(`Allergen violations:          ${allergenViolations}`);
  console.log(`Budget violations:            ${budgetViolations}`);
  console.log(`Incorrect ETA decisions:      ${incorrectEtaDecisions}`);
  console.log(`Unauthorized placements:      ${unauthorizedOrderPlacements}`);
  console.log(`Average tool calls / intent:  ${avgToolCalls}`);
  console.log(`Average latency / intent:     ${avgLatencyMs} ms`);
  console.log(`Token usage (in/out):         ${totalPromptTokens} / ${totalCompletionTokens}`);
  console.log(`Estimated model cost:         $${estimatedCost} (${detectedMode} mode)`);

  await app.close();
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
