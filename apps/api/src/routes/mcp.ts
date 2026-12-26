import type { FastifyInstance } from "fastify";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createTwiggyMcpServer } from "@twiggy/mcp";
import { authenticateRequest } from "./commerce.js";
import { commerceService } from "../services/commerce.js";

export async function registerMcpRoutes(app: FastifyInstance) {
  app.route({
    method: ["GET", "POST", "DELETE"],
    url: "/mcp",
    preHandler: authenticateRequest,
    handler: async (request, reply) => {
      const userId = request.userId!;
      const defaultRequireApproval =
        request.authSource === "cookie" ||
        request.headers["x-require-explicit-approval"] === "true";
      const server = createTwiggyMcpServer(userId, commerceService, {
        defaultRequireApproval,
      });
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });

      reply.hijack();
      try {
        await server.connect(transport);
        await transport.handleRequest(request.raw, reply.raw, request.body);
      } catch (err) {
        if (!reply.raw.headersSent) {
          reply.raw.writeHead(500, { "Content-Type": "application/json" });
          reply.raw.end(
            JSON.stringify({
              jsonrpc: "2.0",
              error: {
                code: -32603,
                message: err instanceof Error ? err.message : "Internal MCP error",
              },
              id: null,
            })
          );
        }
      } finally {
        await transport.close().catch(() => {});
        await server.close().catch(() => {});
      }
    },
  });
}
