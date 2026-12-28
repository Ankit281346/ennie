import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { prisma } from "@twiggy/db";
import { DietInputSchema, EvalTokenRequestSchema } from "@twiggy/shared";
import { parseCookies, serializeCookie } from "../lib/auth.js";
import { AppError, commerceService } from "../services/commerce.js";

const SESSION_COOKIE_NAME = "twiggy_session";
const CSRF_COOKIE_NAME = "twiggy_csrf";
const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

declare module "fastify" {
  interface FastifyRequest {
    userId?: string;
    sessionId?: string;
    csrfToken?: string;
    authSource?: "bearer" | "cookie";
  }
}

function shouldUseSecureCookie(request: FastifyRequest): boolean {
  if (request.headers["x-forwarded-proto"] === "https" || request.protocol === "https") {
    return true;
  }
  return process.env.NODE_ENV === "production" && request.hostname !== "127.0.0.1";
}

function setSessionCookies(
  request: FastifyRequest,
  reply: FastifyReply,
  token: string,
  csrfToken: string
) {
  const secure = shouldUseSecureCookie(request);
  reply.header("Set-Cookie", [
    serializeCookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure,
      sameSite: "Lax",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
    }),
    serializeCookie(CSRF_COOKIE_NAME, csrfToken, {
      httpOnly: false,
      secure,
      sameSite: "Lax",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
    }),
  ]);
}

function clearSessionCookies(request: FastifyRequest, reply: FastifyReply) {
  const secure = shouldUseSecureCookie(request);
  reply.header("Set-Cookie", [
    serializeCookie(SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      secure,
      sameSite: "Lax",
      path: "/",
      maxAge: 0,
    }),
    serializeCookie(CSRF_COOKIE_NAME, "", {
      httpOnly: false,
      secure,
      sameSite: "Lax",
      path: "/",
      maxAge: 0,
    }),
  ]);
}

export async function authenticateRequest(request: FastifyRequest, reply: FastifyReply) {
  const authHeader = request.headers.authorization;
  const cookies = parseCookies(request.headers.cookie);

  let token = "";
  let authSource: "bearer" | "cookie" = "bearer";

  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.slice("Bearer ".length).trim();
    authSource = "bearer";
  } else if (cookies[SESSION_COOKIE_NAME]) {
    token = cookies[SESSION_COOKIE_NAME];
    authSource = "cookie";
  } else {
    return reply.status(401).send({
      error: "UNAUTHORIZED",
      message: "Missing authentication session cookie or Bearer token",
    });
  }

  try {
    const validated = await commerceService.validateSessionToken(token);
    request.userId = validated.userId;
    request.sessionId = validated.sessionId;
    request.csrfToken = validated.csrfToken;
    request.authSource = authSource;
  } catch (err) {
    const code = err instanceof AppError ? err.code : "INVALID_TOKEN";
    const message = err instanceof AppError ? err.message : "Authentication token is invalid or expired";
    return reply.status(401).send({ error: code, message });
  }

  // Enforce CSRF protection on all state-changing cookie-authenticated requests
  const method = request.method.toUpperCase();
  if (
    authSource === "cookie" &&
    (method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE")
  ) {
    const headerCsrf = request.headers["x-csrf-token"];
    const cookieCsrf = cookies[CSRF_COOKIE_NAME];
    if (
      typeof headerCsrf !== "string" ||
      !headerCsrf ||
      headerCsrf !== cookieCsrf ||
      headerCsrf !== request.csrfToken
    ) {
      return reply.status(403).send({
        error: "CSRF_VALIDATION_FAILED",
        message: "Missing or invalid X-CSRF-Token for cookie-authenticated state mutation",
      });
    }
  }
}

export async function registerCommerceRoutes(app: FastifyInstance) {
  const healthHandler = async () => ({
    status: "ok",
    service: "twiggy-commerce-api",
    timestamp: new Date().toISOString(),
  });
  app.get("/health", healthHandler);
  app.get("/api/health", healthHandler);

  // Auth: Register (sets HttpOnly cookie session + CSRF token without exposing JWT to browser JS)
  app.post("/api/auth/register", async (request, reply) => {
    const body = z
      .object({
        email: z.string().email(),
        password: z.string().min(6),
        name: z.string().min(1),
        diet: DietInputSchema.optional(),
        allergens: z.array(z.string()).optional(),
        foodPreferences: z.array(z.string()).optional(),
        defaultBudget: z.number().int().positive().optional(),
        city: z.string().optional(),
        street: z.string().optional(),
      })
      .parse(request.body);
    const result = await commerceService.registerUser(body);
    setSessionCookies(request, reply, result.token, result.csrfToken);
    return reply.status(201).send({
      authenticated: true,
      csrfToken: result.csrfToken,
      user: result.user,
    });
  });

  // Auth: Login (sets HttpOnly cookie session + CSRF token without exposing JWT to browser JS)
  app.post("/api/auth/login", async (request, reply) => {
    const body = z
      .object({
        email: z.string().email(),
        password: z.string().min(1),
      })
      .parse(request.body);
    const result = await commerceService.loginUser(body);
    setSessionCookies(request, reply, result.token, result.csrfToken);
    return {
      authenticated: true,
      csrfToken: result.csrfToken,
      user: result.user,
    };
  });

  // Auth: Browser Quick-Profile isolated session (HttpOnly cookie, zero JS token exposure)
  app.post("/api/auth/eval-session", async (request, reply) => {
    const body = EvalTokenRequestSchema.parse(request.body);
    const result = await commerceService.createEvalUser(body);
    setSessionCookies(request, reply, result.token, result.csrfToken);
    return reply.status(201).send({
      authenticated: true,
      csrfToken: result.csrfToken,
      user: result.user,
    });
  });

  // Mandatory Evaluation Endpoint (external MCP clients & automated evaluators using Bearer token)
  app.post("/api/eval/token", async (request, reply) => {
    const body = EvalTokenRequestSchema.parse(request.body);
    const result = await commerceService.createEvalUser(body);
    return reply.status(201).send({ token: result.token });
  });

  // Shareable Group Order public friend endpoints (unguessable GRP-... join code, zero host PII)
  app.get("/api/group-orders/:code", async (request) => {
    const params = z.object({ code: z.string().min(1) }).parse(request.params);
    return commerceService.getGroupOrderPublic(params.code);
  });

  app.get("/api/group-orders/:code/restaurants/:restaurantId/menu", async (request) => {
    const params = z
      .object({ code: z.string().min(1), restaurantId: z.string().min(1) })
      .parse(request.params);
    return commerceService.getGroupMenuPublic(params.code, params.restaurantId);
  });

  app.post("/api/group-orders/:code/items", async (request) => {
    const params = z.object({ code: z.string().min(1) }).parse(request.params);
    const body = z
      .object({
        participantName: z.string().min(1).max(40),
        dishId: z.string().min(1),
        quantity: z.number().int().positive().max(20).default(1),
        allergens: z.array(z.string()).optional(),
      })
      .parse(request.body);
    return commerceService.addGroupOrderItem(params.code, body);
  });

  app.delete("/api/group-orders/:code/items/:itemId", async (request) => {
    const params = z
      .object({ code: z.string().min(1), itemId: z.string().min(1) })
      .parse(request.params);
    return commerceService.removeGroupOrderItem(params.code, params.itemId);
  });

  // Authenticated routes
  app.register(async (authed) => {
    authed.addHook("preHandler", authenticateRequest);

    authed.get("/api/auth/session", async (request) => {
      const user = await commerceService.getProfile(request.userId!);
      return {
        authenticated: true,
        csrfToken: request.csrfToken,
        user,
      };
    });

    authed.post("/api/auth/logout", async (request, reply) => {
      if (request.sessionId && request.userId) {
        await commerceService.revokeSession(request.sessionId, request.userId);
      }
      clearSessionCookies(request, reply);
      return { loggedOut: true };
    });

    authed.get("/api/profile", async (request) => {
      return commerceService.getProfile(request.userId!);
    });

    authed.patch("/api/profile", async (request) => {
      const body = z
        .object({
          name: z.string().min(1).optional(),
          diet: DietInputSchema.optional(),
          allergens: z.array(z.string()).optional(),
          foodPreferences: z.array(z.string()).optional(),
          defaultBudget: z.number().int().positive().optional(),
        })
        .parse(request.body);
      return commerceService.updateProfile(request.userId!, body);
    });

    authed.get("/api/addresses", async (request) => {
      return prisma.address.findMany({
        where: { userId: request.userId! },
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      });
    });

    authed.post("/api/addresses", async (request, reply) => {
      const body = z
        .object({
          label: z.string().min(1),
          city: z.string().min(1),
          street: z.string().min(1),
          lat: z.number().optional(),
          lng: z.number().optional(),
          isDefault: z.boolean().optional(),
        })
        .parse(request.body);
      const addr = await commerceService.addAddress(request.userId!, body);
      return reply.status(201).send(addr);
    });

    authed.get("/api/restaurants", async (request) => {
      const query = z
        .object({
          city: z.string().optional(),
          cuisine: z.string().optional(),
          query: z.string().optional(),
          maxPriceBand: z.coerce.number().int().min(1).max(4).optional(),
          maxEtaMinutes: z.coerce.number().int().positive().optional(),
          onlyOpen: z
            .enum(["true", "false"])
            .transform((v) => v === "true")
            .optional(),
        })
        .parse(request.query);
      const restaurants = await commerceService.searchRestaurants(request.userId!, query);
      return { restaurants, count: restaurants.length };
    });

    authed.get("/api/restaurants/:id/menu", async (request) => {
      const params = z.object({ id: z.string().min(1) }).parse(request.params);
      const query = z
        .object({
          query: z.string().optional(),
          maxPrice: z.coerce.number().int().positive().optional(),
          minSpice: z.coerce.number().int().min(0).max(5).optional(),
          maxSpice: z.coerce.number().int().min(0).max(5).optional(),
          safeOnly: z
            .enum(["true", "false"])
            .transform((v) => v === "true")
            .optional(),
        })
        .parse(request.query);
      return commerceService.getMenu(request.userId!, params.id, query);
    });

    authed.get("/api/cart", async (request) => {
      return commerceService.viewCart(request.userId!);
    });

    authed.post("/api/cart/items", async (request) => {
      const body = z
        .object({
          dishId: z.string().min(1),
          quantity: z.number().int().positive().default(1),
          replaceRestaurant: z.boolean().optional(),
        })
        .parse(request.body);
      return commerceService.addToCart(request.userId!, body);
    });

    authed.patch("/api/cart/items/:dishId", async (request) => {
      const params = z.object({ dishId: z.string().min(1) }).parse(request.params);
      const body = z.object({ quantity: z.number().int().min(0) }).parse(request.body);
      return commerceService.updateCartItem(request.userId!, {
        dishId: params.dishId,
        quantity: body.quantity,
      });
    });

    authed.delete("/api/cart", async (request) => {
      return commerceService.clearCart(request.userId!);
    });

    authed.post("/api/orders/preview", async (request) => {
      const body = z
        .object({
          budgetLimit: z.number().int().positive().optional(),
          requireApproval: z.boolean().optional(),
        })
        .parse(request.body ?? {});
      return commerceService.previewOrder(request.userId!, {
        budgetLimit: body.budgetLimit,
        requireExplicitApproval: body.requireApproval ?? request.authSource === "cookie",
      });
    });

    authed.post("/api/orders/confirmations/:confirmationId/approve", async (request) => {
      const params = z.object({ confirmationId: z.string().min(1) }).parse(request.params);
      const body = z
        .object({
          highValueConfirmed: z.boolean().optional(),
        })
        .parse(request.body ?? {});
      return commerceService.approveConfirmation(request.userId!, params.confirmationId, body);
    });

    authed.post("/api/orders", async (request, reply) => {
      const body = z
        .object({
          confirmationId: z.string().min(1),
          highValueConfirmed: z.boolean().optional(),
          addressId: z.string().optional(),
        })
        .parse(request.body);
      const order = await commerceService.placeOrder(request.userId!, body);
      return reply.status(201).send(order);
    });

    authed.get("/api/orders", async (request) => {
      const orders = await commerceService.listOrders(request.userId!);
      return { orders };
    });

    authed.get("/api/orders/:id", async (request) => {
      const params = z.object({ id: z.string().min(1) }).parse(request.params);
      return commerceService.trackOrder(request.userId!, params.id);
    });

    authed.post("/api/orders/:id/cancel", async (request) => {
      const params = z.object({ id: z.string().min(1) }).parse(request.params);
      const body = z.object({ reason: z.string().optional() }).parse(request.body ?? {});
      return commerceService.cancelOrder(request.userId!, params.id, body.reason);
    });

    // Conversations persistence for Genie Web UI
    authed.get("/api/conversations", async (request) => {
      const conversations = await prisma.conversation.findMany({
        where: { userId: request.userId! },
        orderBy: { updatedAt: "desc" },
        take: 30,
      });
      return { conversations };
    });

    authed.post("/api/conversations", async (request, reply) => {
      const body = z
        .object({ title: z.string().min(1).default("New Order Chat") })
        .parse(request.body ?? {});
      const convo = await prisma.conversation.create({
        data: { userId: request.userId!, title: body.title },
      });
      return reply.status(201).send(convo);
    });

    authed.get("/api/conversations/:id", async (request) => {
      const params = z.object({ id: z.string().min(1) }).parse(request.params);
      const convo = await prisma.conversation.findFirst({
        where: { id: params.id, userId: request.userId! },
        include: { messages: { orderBy: { createdAt: "asc" } } },
      });
      if (!convo) {
        throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found");
      }
      return convo;
    });

    authed.post("/api/conversations/:id/messages", async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).parse(request.params);
      const body = z
        .object({
          role: z.enum(["user", "assistant"]),
          content: z.string(),
          toolTracesJson: z.unknown().optional(),
        })
        .parse(request.body);
      const convo = await prisma.conversation.findFirst({
        where: { id: params.id, userId: request.userId! },
      });
      if (!convo) {
        throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found");
      }
      const msg = await prisma.message.create({
        data: {
          conversationId: convo.id,
          role: body.role,
          content: body.content,
          toolTracesJson: body.toolTracesJson ?? undefined,
        },
      });
      await prisma.conversation.update({
        where: { id: convo.id },
        data: {
          updatedAt: new Date(),
          ...(convo.title === "New Order Chat" && body.role === "user"
            ? { title: body.content.slice(0, 60) }
            : {}),
        },
      });
      return reply.status(201).send(msg);
    });

    // Context-aware time-of-day & weather suggestions
    authed.get("/api/suggestions/context", async (request) => {
      const query = z.object({ city: z.string().optional() }).parse(request.query ?? {});
      return commerceService.getContextualSuggestions(request.userId!, query.city);
    });

    // Host Group Order management (only host can create/list/sync into checkout cart)
    authed.get("/api/group-orders", async (request) => {
      const groups = await commerceService.listHostGroupOrders(request.userId!);
      return { groups };
    });

    authed.post("/api/group-orders", async (request, reply) => {
      const body = z.object({ title: z.string().optional() }).parse(request.body ?? {});
      const group = await commerceService.createGroupOrder(request.userId!, body.title);
      return reply.status(201).send(group);
    });

    authed.post("/api/group-orders/:code/sync-to-cart", async (request) => {
      const params = z.object({ code: z.string().min(1) }).parse(request.params);
      return commerceService.syncGroupOrderToCart(request.userId!, params.code);
    });
  });
}
