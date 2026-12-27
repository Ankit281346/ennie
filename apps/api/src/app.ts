import Fastify from "fastify";
import cors from "@fastify/cors";
import { ZodError } from "zod";
import { registerCommerceRoutes } from "./routes/commerce.js";
import { registerMcpRoutes } from "./routes/mcp.js";
import { AppError } from "./services/commerce.js";

export async function buildApp() {
  const app = Fastify({
    logger: process.env.NODE_ENV !== "test",
    trustProxy: true,
  });

  await app.register(cors, {
    origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(",") : ["http://localhost:3000", "http://127.0.0.1:3000"],
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token", "mcp-session-id", "Accept"],
    exposedHeaders: ["mcp-session-id"],
  });

  app.setErrorHandler((err, _request, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.statusCode).send({
        error: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      });
    }
    if (err instanceof ZodError) {
      return reply.status(400).send({
        error: "VALIDATION_ERROR",
        message: "Invalid request payload",
        details: err.flatten(),
      });
    }
    app.log.error(err);
    return reply.status(500).send({
      error: "INTERNAL_ERROR",
      message: "An unexpected error occurred",
    });
  });

  await registerCommerceRoutes(app);
  await registerMcpRoutes(app);

  return app;
}
