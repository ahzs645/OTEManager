import { createFileRoute } from "@tanstack/react-router";
import { makeFunctionReference } from "convex/server";
import { z } from "zod";

const template = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  fields: z.array(z.object({
    label: z.string().trim().min(1).max(80),
    multiline: z.boolean(),
    required: z.boolean(),
  })).min(1).max(12),
  revision: z.number().int().nonnegative(),
  definition: z.string().max(20000).refine((text) => { try { const value = JSON.parse(text); return !!value && typeof value === "object" && typeof value.kind === "string"; } catch { return false; } }).optional(),
});

export const Route = createFileRoute("/api/issue-section-templates")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { connection } = await import("../../../server/convex");
          const { client, secret } = connection();
          const templates = await client.query(makeFunctionReference<"query">("issueSections:list"), { secret });
          return Response.json({ templates }, { headers: { "Cache-Control": "no-store" } });
        } catch {
          return Response.json({ error: "Could not load section templates." }, { status: 503 });
        }
      },
      POST: async ({ request }) => {
        const origin = request.headers.get("origin");
        const site = request.headers.get("sec-fetch-site");
        if (site === "cross-site" || (origin && origin !== new URL(request.url).origin && site !== "same-origin"))
          return Response.json({ error: "Open Issue Studio to save a template." }, { status: 403 });
        if (!request.headers.get("content-type")?.startsWith("application/json"))
          return Response.json({ error: "Expected a JSON section template." }, { status: 415 });
        const parsed = template.safeParse(await request.json().catch(() => null));
        if (!parsed.success || new Set(parsed.data.fields.map((field) => field.label.toLocaleLowerCase())).size !== parsed.data.fields.length)
          return Response.json({ error: "Use a section name and 1–12 uniquely named inputs." }, { status: 400 });
        try {
          const { connection } = await import("../../../server/convex");
          const { client, secret } = connection();
          const saved = await client.mutation(makeFunctionReference<"mutation">("issueSections:save"), { secret, template: parsed.data });
          return Response.json({ template: saved });
        } catch (error) {
          if (error instanceof Error && error.message.includes("This template changed"))
            return Response.json({ error: "This template changed. Reload the library and try again." }, { status: 409 });
          return Response.json({ error: "Could not save this section template." }, { status: 503 });
        }
      },
    },
  },
});
