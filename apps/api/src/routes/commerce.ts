import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { prisma } from "@twiggy/db";
import { DIET_TYPES, EvalTokenRequestSchema } from "@twiggy/shared";
import { verifyUserToken } from "../lib/auth.js";
import { AppError, commerceService } from "../services/commerce.js";

declare module "fastify" {
  interface FastifyRequest {
    userId?: string;
  }
}

export async function authenticateRequest(request: FastifyRequest, reply: FastifyReply) {
  const authHeader = request.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return reply.status(401).send({
      error: "UNAUTHORIZED",
      message: "Missing or invalid Authorization Bearer token",
    });
  }
  const token = authHeader.slice("Bearer ".length).trim();
  try {
    const payload = await verifyUserToken(token);
    request.userId = payload.sub;
  } catch {
    return reply.status(401).send({
      error: "INVALID_TOKEN",
      message: "Authentication token is invalid or expired",
    });
  }
}

export async function registerCommerceRoutes(app: FastifyInstance) {
  app.get("/health", async () => ({
    status: "ok",
    service: "twiggy-commerce-api",
    timestamp: new Date().toISOString(),
  }));

  // Auth: Register
  app.post("/api/auth/register", async (request, reply) => {
    const body = z
      .object({
        email: z.string().email(),
        password: z.string().min(6),
        name: z.string().min(1),
        diet: z.enum(DIET_TYPES).optional(),
        allergens: z.array(z.string()).optional(),
        foodPreferences: z.array(z.string()).optional(),
        defaultBudget: z.number().int().positive().optional(),
        city: z.string().optional(),
        street: z.string().optional(),
      })
      .parse(request.body);
    const result = await commerceService.registerUser(body);
    return reply.status(201).send(result);
  });

  // Auth: Login
  app.post("/api/auth/login", async (request) => {
    const body = z
      .object({
        email: z.string().email(),
        password: z.string().min(1),
      })
      .parse(request.body);
    return commerceService.loginUser(body);
  });

  // Mandatory Evaluation Endpoint
  app.post("/api/eval/token", async (request, reply) => {
    const body = EvalTokenRequestSchema.parse(request.body);
    const result = await commerceService.createEvalUser(body);
    return reply.status(201).send({ token: result.token });
  });

  // Authenticated routes
  app.register(async (authed) => {
    authed.addHook("preHandler", authenticateRequest);

    authed.get("/api/profile", async (request) => {
      return commerceService.getProfile(request.userId!);
    });

    authed.patch("/api/profile", async (request) => {
      const body = z
        .object({
          name: z.string().min(1).optional(),
          diet: z.enum(DIET_TYPES).optional(),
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
        })
        .parse(request.body ?? {});
      return commerceService.previewOrder(request.userId!, body);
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
  });
}
