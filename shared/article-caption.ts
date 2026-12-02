export const CAPTION_PROMPT_LIMIT = 2_000;
export const CAPTION_CONTEXT_LIMIT = 24_000;
export const CAPTION_MODEL_ID = /^[\w.-]+\/[\w./:+-]+$/;

export type CaptionSetup = { available: boolean; model: string; personalKey: boolean };
export type CaptionModel = { id: string; name: string };
export type CaptionPrompt = { name: string; text: string };

export const DEFAULT_CAPTION_PROMPT =
  "Write a concise newspaper caption that describes the photo and explains its connection to the article.";
