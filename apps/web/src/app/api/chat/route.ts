import { NextRequest } from "next/server";
import { runGenieTurn, type UserProfile } from "@/lib/genie-agent";

export const runtime = "nodejs";

const EXPLICIT_USER_CONFIRM_RE =
  /^(?:yes|y|yeah|yep|confirm|confirmed|approve|approved|place\s*(?:it|the\s*order|order)?|go\s*ahead|proceed|do\s*it|ok(?:ay)?|sure|haan|haa|haanji|bilkul|thik\s*hai|kar\s*do|order\s*kar\s*do|book\s*kar\s*do|yes,?\s*(?:please|confirm|approve|place\s*(?:it|the\s*order)?|go\s*ahead|i\s*confirm)|confirm\s*high\s*value)(?:[\s!.,]*)$/i;

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const cookieToken = req.cookies.get("twiggy_session")?.value;
  let token = "";
  let authSource: "bearer" | "cookie" = "bearer";

  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.slice("Bearer ".length).trim();
    authSource = "bearer";
  } else if (cookieToken) {
    const cookieCsrf = req.cookies.get("twiggy_csrf")?.value;
    const headerCsrf = req.headers.get("x-csrf-token");
    if (!cookieCsrf || !headerCsrf || headerCsrf !== cookieCsrf) {
      return new Response(
        JSON.stringify({
          error: "CSRF_VALIDATION_FAILED",
          message: "Missing or invalid X-CSRF-Token header",
        }),
        {
          status: 403,
          headers: { "Content-Type": "application/json" },
        }
      );
    }
    token = cookieToken;
    authSource = "cookie";
  } else {
    return new Response(JSON.stringify({ error: "Missing session cookie or Bearer token" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const body = (await req.json()) as {
    messages: Array<{ role: "user" | "assistant"; content: string }>;
    pendingConfirmationId?: string | null;
    pendingRequiresHighValue?: boolean;
  };

  const apiUrl = process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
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

  // Allow typed user confirmations ("yes", "confirm", etc.) in the authenticated web chat
  // to record server-side approval on the pending confirmation before invoking Genie/MCP.
  const latestMsg = body.messages?.[body.messages.length - 1];
  const prevAssistantMsg = [...(body.messages ?? [])]
    .reverse()
    .find((m) => m.role === "assistant");
  let approvalWarning: string | null = null;

  if (
    authSource === "cookie" &&
    body.pendingConfirmationId &&
    latestMsg?.role === "user" &&
    EXPLICIT_USER_CONFIRM_RE.test(latestMsg.content.trim())
  ) {
    const userAckHighValue =
      !body.pendingRequiresHighValue ||
      /\b(high[\s-]?value|2,?000)\b/i.test(latestMsg.content) ||
      Boolean(prevAssistantMsg && /(?:exceeds|above)\s*₹?\s*2,?000|high-value/i.test(prevAssistantMsg.content));

    if (userAckHighValue) {
      const approveRes = await fetch(
        `${apiUrl}/api/orders/confirmations/${encodeURIComponent(body.pendingConfirmationId)}/approve`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            highValueConfirmed: body.pendingRequiresHighValue ? true : undefined,
          }),
        }
      );
      if (!approveRes.ok) {
        const errPayload = (await approveRes.json().catch(() => ({}))) as { message?: string };
        approvalWarning = errPayload.message || "Could not approve confirmation.";
      }
    }
  }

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
          approvalWarning,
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
