import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/article-caption")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleArticleCaption } = await import("../../../server/article-caption");
        return handleArticleCaption(request);
      },
    },
  },
});
