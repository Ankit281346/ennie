import { buildApp } from "./app.js";

const port = Number(process.env.PORT || process.env.API_PORT || 4000);
const host = process.env.API_HOST || "0.0.0.0";

const app = await buildApp();

try {
  await app.listen({ port, host });
  console.log(`Twiggy Commerce API + Remote MCP Server listening on http://${host}:${port}`);
  console.log(`Remote MCP endpoint: http://localhost:${port}/mcp`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
