import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

const tokenPath = join(homedir(), ".config", "otemanager", "article-documents-mcp-token");
const token = process.env.OTE_ARTICLE_MCP_TOKEN?.trim() || (await readFile(tokenPath, "utf8")).trim();
if (!token) throw new Error("The OTEManager article MCP credential is empty.");

const endpoint = new URL(
  "/api/mcp/article-documents",
  "https://otemanager.k8s.overtheedgepaper.ca",
);
const remote = new Client({ name: "otemanager-local-bridge", version: "1.0.0" });
await remote.connect(new StreamableHTTPClientTransport(endpoint, {
  requestInit: { headers: { Authorization: `Bearer ${token}` } },
}));

const server = new Server(
  { name: "otemanager-article-documents", version: "1.0.0" },
  { capabilities: { tools: {} } },
);
server.setRequestHandler(ListToolsRequestSchema, (request) => remote.listTools(request.params));
server.setRequestHandler(CallToolRequestSchema, (request) => remote.callTool(request.params));
server.onclose = () => void remote.close();
await server.connect(new StdioServerTransport());
