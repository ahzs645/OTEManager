import { createFileRoute } from "@tanstack/react-router";

async function handleRequest({ request }: { request: Request }) {
  const { handleArticleDocumentsMcp } = await import(
    "../../../../server/article-documents-mcp"
  );
  return handleArticleDocumentsMcp(request);
}

export const Route = createFileRoute("/api/mcp/article-documents")({
  server: {
    handlers: {
      POST: handleRequest,
      GET: handleRequest,
      DELETE: handleRequest,
    },
  },
});
