import { createHash, timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import {
  copyArticleWordText,
  draftWordStatuses,
  listWordDrafts,
} from "./import-article-documents";

const digest = (value: string) => createHash("sha256").update(value).digest();

function toolResult(result: Record<string, unknown>) {
  return {
    structuredContent: result,
    content: [{ type: "text" as const, text: JSON.stringify(result) }],
    ...(result.status === "failed" ? { isError: true } : {}),
  };
}

export async function handleArticleDocumentsMcp(request: Request) {
  const token = process.env.OTE_ARTICLE_MCP_TOKEN;
  if (!token)
    return Response.json({ error: "Article documents MCP is not configured." }, { status: 503 });
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== new URL(request.url).origin)
    return Response.json({ error: "Origin is not allowed." }, { status: 403 });
  const bearer = request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!bearer || !timingSafeEqual(digest(bearer), digest(token)))
    return Response.json({ error: "Unauthorized." }, {
      status: 401, headers: { "WWW-Authenticate": "Bearer" },
    });
  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: { Allow: "POST" } });

  const server = new McpServer({ name: "otemanager-article-documents", version: "1.0.0" });
  server.registerTool("list_word_drafts", {
    title: "Find drafts with Word manuscripts",
    description: "List a page of articles with empty article text and a Word manuscript. Includes existing publication assignments and file names.",
    inputSchema: {
      status: z.enum(draftWordStatuses).default("Draft"),
      page: z.number().int().min(1).default(1),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ status, page }) => toolResult(await listWordDrafts(status, page)));
  server.registerTool("import_word_draft", {
    title: "Copy a Word manuscript into a draft",
    description: "Use preview to check that the manuscript converts. Otherwise fill the empty article text for this draft. The original attachment is retained, inline images are skipped, and Issue Studio receives the text for an already assigned article.",
    inputSchema: {
      articleId: z.string().trim().min(1).max(128),
      preview: z.boolean().default(false),
    },
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ articleId, preview }) => toolResult(await copyArticleWordText(articleId, {
    draftOnly: true,
    preview,
  })));

  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
    maxRequestBodySize: 64 * 1024,
  });
  try {
    await server.connect(transport);
    const response = await transport.handleRequest(request);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } finally {
    await server.close();
  }
}
