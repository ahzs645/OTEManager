import { makeFunctionReference } from "convex/server";
import { convexTest } from "convex-test";
import { expect, test, vi } from "vitest";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.{ts,js}");
const list = makeFunctionReference<"query">("issueSections:list");
const save = makeFunctionReference<"mutation">("issueSections:save");
const secret = "section-template-test-secret";

test("section templates are shared across clients and reject stale edits", async () => {
  vi.stubEnv("CONVEX_SERVER_SECRET", secret);
  const backend = convexTest(schema, modules);
  const template = {
    id: "f1588de1-6ba1-4828-85ca-6f2b3f30cf6c",
    name: "Campus updates",
    fields: [
      { label: "Location", multiline: false, required: true },
      { label: "Details", multiline: true, required: false },
    ],
    revision: 0,
  };
  await expect(backend.query(list, { secret: "invalid" })).rejects.toThrow();
  expect(await backend.query(list, { secret })).toEqual([]);
  const stored = await backend.mutation(save, { secret, template });
  expect(stored).toEqual({ ...template, revision: 1 });
  await expect(backend.mutation(save, { secret, template })).rejects.toThrow(/template changed/);
  const changed = await backend.mutation(save, { secret, template: { ...stored, name: "Campus brief" } });
  expect(await backend.query(list, { secret })).toEqual([changed]);
  // A layout made in Pages is kept when the older designer saves the same template without it.
  const definition = JSON.stringify({ kind: "president", look: "tint", code: '{ "text": "{title}" }' });
  const drawn = await backend.mutation(save, { secret, template: { ...changed, definition } });
  expect(drawn.definition).toBe(definition);
  const { definition: _omitted, ...plain } = drawn;
  expect((await backend.mutation(save, { secret, template: { ...plain, name: "Renamed" } })).definition).toBe(definition);
  await expect(backend.mutation(save, { secret, template: { ...changed, revision: 4, definition: "x".repeat(50001) } })).rejects.toThrow(/too long/);
});
