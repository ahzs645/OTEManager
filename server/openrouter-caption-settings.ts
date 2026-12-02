import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { CAPTION_MODEL_ID, type CaptionModel, type CaptionSetup } from "../shared/article-caption";

const api = "https://openrouter.ai/api/v1";
const cookieName = "ote-caption-key";
const cookiePath = "/api/article-caption";
const maxAge = 30 * 24 * 60 * 60;
const apiKeySchema = z.string().trim().min(16).max(512).regex(/^[\x21-\x7e]+$/);
const defaultModel = "openai/gpt-4.1-mini";

function encryptionKey() {
  const secret = process.env.CONVEX_SERVER_SECRET;
  if (!secret) throw new Error("The server cannot store browser credentials.");
  return createHash("sha256").update("OTEManager OpenRouter credential\0").update(secret).digest();
}

function encrypt(apiKey: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), nonce);
  const data = Buffer.concat([cipher.update(JSON.stringify({ apiKey, expires: Date.now() + maxAge * 1000 })), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), data]).toString("base64url");
}

function personalApiKey(request: Request) {
  const token = request.headers.get("cookie")?.split(";")
    .map((part) => part.trim()).find((part) => part.startsWith(`${cookieName}=`))
    ?.slice(cookieName.length + 1);
  if (!token || token.length > 2048 || !/^[\w-]+$/.test(token)) return undefined;
  try {
    const data = Buffer.from(token, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    const value = JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString());
    if (typeof value.expires === "number" && value.expires > Date.now()) return apiKeySchema.parse(value.apiKey);
  } catch { /* An expired or invalid cookie has no credentials. */ }
}

export function captionCredentials(request: Request): CaptionSetup & { apiKey?: string } {
  const personalKey = personalApiKey(request);
  const apiKey = personalKey || process.env.OPENROUTER_API_KEY?.trim();
  return {
    apiKey,
    available: Boolean(apiKey),
    personalKey: Boolean(personalKey),
    model: process.env.OPENROUTER_CAPTION_MODEL?.trim() || defaultModel,
  };
}

export function isCaptionRequestSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  return site !== "cross-site" && (!origin || new URL(request.url).origin === origin || site === "same-origin");
}

export function captionSettingsResponse(request: Request) {
  const { available, model, personalKey } = captionCredentials(request);
  return Response.json({ available, model, personalKey }, { headers: { "Cache-Control": "no-store" } });
}

function cookie(value: string, lifetime: number) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${cookieName}=${value}; Path=${cookiePath}; HttpOnly; SameSite=Strict; Max-Age=${lifetime}${secure}`;
}

export async function updateCaptionKey(request: Request) {
  if (!isCaptionRequestSameOrigin(request)) return Response.json({ error: "Open OTEManager Settings to manage your key." }, { status: 403 });
  if (request.method === "DELETE") {
    return new Response(null, { status: 204, headers: { "Set-Cookie": cookie("", 0), "Cache-Control": "no-store" } });
  }
  const parsed = apiKeySchema.safeParse((await request.json().catch(() => null))?.apiKey);
  if (!parsed.success) return Response.json({ error: "Enter a valid OpenRouter API key." }, { status: 400 });
  try {
    const encrypted = encrypt(parsed.data);
    const response = await fetch(`${api}/key`, {
      headers: { Authorization: `Bearer ${parsed.data}` },
      redirect: "error", signal: AbortSignal.timeout(10000),
    });
    if (response.status === 401 || response.status === 403) {
      return Response.json({ error: "OpenRouter rejected this API key." }, { status: 400 });
    }
    if (!response.ok) throw new Error("Key verification failed");
    return new Response(null, { status: 204, headers: { "Set-Cookie": cookie(encrypted, maxAge), "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not verify and save the OpenRouter key. Try again." }, { status: 502 });
  }
}

export async function captionModelList() {
  try {
    const response = await fetch(`${api}/models?output_modalities=text`, {
      redirect: "error", signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("OpenRouter model list unavailable");
    const { data } = await response.json();
    if (!Array.isArray(data)) throw new Error("OpenRouter returned an invalid model list");
    const models: CaptionModel[] = [];
    for (const entry of data) {
      if (typeof entry?.id !== "string" || !CAPTION_MODEL_ID.test(entry.id) ||
          !Array.isArray(entry.architecture?.input_modalities) || !entry.architecture.input_modalities.includes("image") ||
          !Array.isArray(entry.architecture?.output_modalities) || !entry.architecture.output_modalities.includes("text")) continue;
      models.push({ id: entry.id, name: typeof entry.name === "string" ? entry.name : entry.id });
    }
    return Response.json({ models: models.sort((a, b) => a.name.localeCompare(b.name)) });
  } catch {
    return Response.json({ error: "Could not load OpenRouter’s vision models. Try again." }, { status: 502 });
  }
}
