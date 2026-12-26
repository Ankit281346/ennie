import { NextRequest } from "next/server";
import { runGenieTurn, type UserProfile } from "@/lib/genie-agent";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "Missing Bearer token" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  const token = authHeader.slice("Bearer ".length).trim();

  const body = (await req.json()) as {
    messages: Array<{ role: "user" | "assistant"; content: string }>;
    pendingConfirmationId?: string | null;
    pendingRequiresHighValue?: boolean;
  };

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
  const profileRes = await fetch(`${apiUrl}/api/profile`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!profileRes.ok) {
    return new Response(JSON.stringify({ error: "Invalid or expired user token" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  const profile = (await profileRes.json()) as UserProfile;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      try {
        const result = await runGenieTurn({
          token,
          profile,
          messages: body.messages,
          pendingConfirmationId: body.pendingConfirmationId,
          pendingRequiresHighValue: body.pendingRequiresHighValue,
          callbacks: {
            onToolStart: (t) => send("tool_start", t),
            onToolResult: (t) => send("tool_result", t),
            onTextDelta: (delta) => send("text_delta", { delta }),
            onCards: (cards) => send("cards", { cards }),
            onCartUpdate: (cart) => send("cart_update", cart),
            onPreviewUpdate: (preview) => send("preview_update", preview),
          },
        });
        send("done", {
          text: result.text,
          traces: result.traces,
          mode: result.mode,
          provider: result.provider,
          usage: result.usage,
        });
      } catch (err) {
        send("error", {
          message: err instanceof Error ? err.message : "Genie failed to process request",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
