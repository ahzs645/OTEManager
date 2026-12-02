import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireServer } from "./lib/auth";

const field = v.object({ label: v.string(), multiline: v.boolean(), required: v.boolean() });
const template = v.object({
  id: v.string(),
  name: v.string(),
  fields: v.array(field),
  revision: v.number(),
});
const limit = 150;

export const list = query({
  args: { secret: v.string() },
  returns: v.array(template),
  handler: async (ctx, { secret }) => {
    requireServer(secret);
    const rows = await ctx.db.query("issueSectionTemplates").take(limit);
    return rows.map(({ id, name, fields, revision }) => ({ id, name, fields, revision }));
  },
});

export const save = mutation({
  args: { secret: v.string(), template },
  returns: template,
  handler: async (ctx, { secret, template: input }) => {
    requireServer(secret);
    const name = input.name.trim();
    const fields = input.fields.map((item) => ({ ...item, label: item.label.trim() }));
    if (
      !/^[a-f0-9-]{36}$/.test(input.id) || !name || name.length > 80 ||
      fields.length < 1 || fields.length > 12 ||
      fields.some((item) => !item.label || item.label.length > 80) ||
      new Set(fields.map((item) => item.label.toLocaleLowerCase())).size !== fields.length
    ) throw new Error("Use a section name and 1–12 uniquely named inputs.");
    const previous = await ctx.db.query("issueSectionTemplates")
      .withIndex("by_legacy_id", (q) => q.eq("id", input.id)).unique();
    if ((previous?.revision ?? 0) !== input.revision)
      throw new Error("This template changed. Reload the library and try again.");
    if (!previous && (await ctx.db.query("issueSectionTemplates").take(limit)).length >= limit)
      throw new Error("The section library has reached its template limit.");
    const saved = { id: input.id, name, fields, revision: input.revision + 1 };
    if (previous) await ctx.db.replace(previous._id, saved);
    else await ctx.db.insert("issueSectionTemplates", saved);
    return saved;
  },
});
