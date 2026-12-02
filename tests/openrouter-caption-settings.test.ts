import { afterEach, expect, test, vi } from "vitest";
import { captionCredentials, captionModelList, captionSettingsResponse, updateCaptionKey } from "../server/openrouter-caption-settings";

const url = "https://ote.test/api/article-caption";
const key = "sk-or-test-caption-credential";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("a verified key is scoped to its browser and never returned by settings", async () => {
  vi.stubEnv("CONVEX_SERVER_SECRET", "test-encryption-secret");
  vi.stubEnv("OPENROUTER_API_KEY", "");
  vi.stubEnv("NODE_ENV", "production");
  const fetch = vi.fn().mockResolvedValue(Response.json({ data: {} }));
  vi.stubGlobal("fetch", fetch);

  const saved = await updateCaptionKey(new Request(url, { method: "PUT", body: JSON.stringify({ apiKey: key }) }));
  expect(saved.status).toBe(204);
  expect(fetch).toHaveBeenCalledWith("https://openrouter.ai/api/v1/key", expect.objectContaining({ headers: { Authorization: `Bearer ${key}` } }));
  const header = saved.headers.get("set-cookie")!;
  expect(header).toContain("HttpOnly; SameSite=Strict");
  expect(header).toContain("; Secure");
  expect(header).not.toContain(key);
  const cookie = header.split(";")[0];
  const request = new Request(url, { headers: { cookie } });
  expect(captionCredentials(request).apiKey).toBe(key);
  const status = await captionSettingsResponse(request).json();
  expect(status).toMatchObject({ available: true, personalKey: true });
  expect(status).not.toHaveProperty("apiKey");
  expect(captionCredentials(new Request(url)).available).toBe(false);
  const removed = await updateCaptionKey(new Request(url, { method: "DELETE", headers: { cookie } }));
  expect(removed.headers.get("set-cookie")).toContain("Max-Age=0");
});

test("caption models accept photos and return text", async () => {
  const architecture = (input_modalities: string[], output_modalities: string[]) => ({ input_modalities, output_modalities });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: [
    { id: "provider/vision", name: "Vision", architecture: architecture(["text", "image"], ["text"]) },
    { id: "provider/text", name: "Text only", architecture: architecture(["text"], ["text"]) },
    { id: "provider/image", name: "Image output", architecture: architecture(["text", "image"], ["image"]) },
  ] })));
  expect(await (await captionModelList()).json()).toEqual({ models: [{ id: "provider/vision", name: "Vision" }] });
});
