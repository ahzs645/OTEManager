import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/issue-studio/$issueId/indesign-package")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { handleInDesignPackage } = await import("../../../../../server/issue-studio-indesign");
        return handleInDesignPackage(request, params.issueId);
      },
    },
  },
});
