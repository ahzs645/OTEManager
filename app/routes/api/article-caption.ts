import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/article-caption")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { captionModelList, captionSettingsResponse } = await import("../../../server/openrouter-caption-settings");
        return new URL(request.url).searchParams.has("models") ? captionModelList() : captionSettingsResponse(request);
      },
      PUT: async ({ request }) => {
        const { updateCaptionKey } = await import("../../../server/openrouter-caption-settings");
        return updateCaptionKey(request);
      },
      DELETE: async ({ request }) => {
        const { updateCaptionKey } = await import("../../../server/openrouter-caption-settings");
        return updateCaptionKey(request);
      },
      POST: async ({ request }) => {
        const { handleArticleCaption } = await import("../../../server/article-caption");
        return handleArticleCaption(request);
      },
    },
  },
});
