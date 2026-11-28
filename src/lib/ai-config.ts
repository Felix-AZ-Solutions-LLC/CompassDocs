// Resolution and storage of AI credentials/model. The Anthropic API key can be
// set from the admin GUI (stored in the settings table) or via the
// ANTHROPIC_API_KEY environment variable; the GUI value takes precedence. The
// key is a secret — it is never returned to the client, only whether one is set
// and where it came from.
//
// Server-only: imports the Postgres data layer. Never import from a client
// component.

import Anthropic from "@anthropic-ai/sdk";
import { getSetting, setSetting } from "./db";
import { metric } from "./metrics";
import { safeFetch } from "./safe-fetch";
import { isCloud, platformValue } from "./cloud";
import type { AiFeature } from "./plan-shared";
import { estimateCostUsd } from "./helpdesk/claude/shared";

const KEY_SETTING = "anthropic_api_key";
const MODEL_SETTING = "ai_model";

export const DEFAULT_AI_MODEL = process.env.COMPASSDOCS_AI_MODEL || "claude-opus-5-5";

// Models offered in the settings dropdown (1.20.0: the current generation,
// exact IDs with no date suffix). Admins can still store any id via the
// COMPASSDOCS_AI_MODEL env var; an unknown stored value is preserved and shown,
// and is called the way it was before 1.20.0 (see modelProfile).
export const AI_MODELS: { value: string; label: string }[] = [
  { value: "claude-opus-5-5", label: "Claude Opus 5.5 — most capable" },
  { value: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 — balanced" },
  { value: "claude-haiku-5-5", label: "Claude Haiku 5.5 — fastest" },
];

/** A model's display name for the UI ("Claude Opus 5.5"), or the raw id for an unknown one. */
export function modelLabel(model: string): string {
  const hit = AI_MODELS.find((m) => m.value === model);
  return hit ? hit.label.split(" — ")[0] : model;
}

export type AiEffort = "low" | "medium" | "high";

/**
 * What a model accepts, so a request only sends what that model takes.
 * The three current models (1.20.0) always think adaptively and take
 * `output_config.effort`; Opus 5.5 and Sonnet 5.5 take server-side refusal
 * fallbacks (`fallbacks: "default"`) on the first-party API (Haiku 5.5 has
 * none), and both run the dynamic-filtering web search. Any other stored id
 * (an older model, or one set through COMPASSDOCS_AI_MODEL) is "legacy": its
 * requests go out exactly as before 1.20.0, with no thinking, effort,
 * fallback or web search fields, so nothing that used to work starts to 400.
 */
export interface ModelProfile {
  current: boolean;
  /** `fallbacks: "default"` (beta server-side-fallback-2026-07-01) on the first-party API. */
  fallbacks: boolean;
  /** `web_search_20260209` is documented for this model. */
  webSearch: boolean;
}

export function modelProfile(model: string): ModelProfile {
  switch (model) {
    case "claude-opus-5-5":
    case "claude-sonnet-5-5":
      return { current: true, fallbacks: true, webSearch: true };
    case "claude-haiku-5-5":
      return { current: true, fallbacks: false, webSearch: false };
    default:
      return { current: false, fallbacks: false, webSearch: false };
  }
}

/** The beta that turns on `fallbacks: "default"`. */
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

/**
 * Room for adaptive thinking on top of the visible reply: thinking counts
 * toward max_tokens even when its text is not returned.
 */
export function thinkingHeadroom(effort: AiEffort): number {
  return effort === "low" ? 4_000 : effort === "medium" ? 8_000 : 16_000;
}

/**
 * The one place an Anthropic client is made. COMPASSDOCS_ANTHROPIC_BASE_URL
 * points it somewhere else (the in-process fake Messages API in tests, the
 * fake server the e2e rig starts); unset, the SDK's default applies.
 */
export function anthropicClient(apiKey: string): Anthropic {
  const baseURL = process.env.COMPASSDOCS_ANTHROPIC_BASE_URL?.trim() || undefined;
  return new Anthropic({ apiKey, ...(baseURL ? { baseURL } : {}) });
}

/** Claude declined the request (stop_reason "refusal"); the message is safe to show. */
export class AiRefusalError extends Error {
  constructor(message = "Claude declined this request.") {
    super(message);
    this.name = "AiRefusalError";
  }
}

/** "platform": cloud mode's ANTHROPIC_API_KEY, which wins and is read-only (lib/cloud, 1.21.0). */
export type AiKeySource = "platform" | "settings" | "env" | "none";

let testAi: { key?: string; model?: string; provider?: "anthropic" | "openai" } | null = null;
/** Tests: answer these instead of the stored key, model and provider in this process (null = the stored ones). */
export function setAiConfigForTests(v: { key?: string; model?: string; provider?: "anthropic" | "openai" } | null): void {
  testAi = v;
}

async function storedKey(): Promise<string> {
  return (await getSetting(KEY_SETTING))?.trim() || "";
}

/** The effective API key: the GUI-stored one, else the environment variable. */
export async function getAnthropicKey(): Promise<string | undefined> {
  if (testAi?.key !== undefined) return testAi.key || undefined;
  return platformValue("ANTHROPIC_API_KEY") || (await storedKey()) || process.env.ANTHROPIC_API_KEY || undefined;
}

/** Where the effective key comes from (for showing status in the GUI). */
export async function getAiKeySource(): Promise<AiKeySource> {
  if (platformValue("ANTHROPIC_API_KEY")) return "platform";
  if (await storedKey()) return "settings";
  if (process.env.ANTHROPIC_API_KEY) return "env";
  return "none";
}

export async function setAnthropicKey(key: string): Promise<void> {
  await setSetting(KEY_SETTING, key.trim());
}

/** Remove the GUI-stored key (falls back to the env var, if any). */
export async function clearAnthropicKey(): Promise<void> {
  await setSetting(KEY_SETTING, "");
}

/** The model id to use for AI requests. */
export async function getAiModel(): Promise<string> {
  if (testAi?.model) return testAi.model;
  return (await getSetting(MODEL_SETTING))?.trim() || DEFAULT_AI_MODEL;
}

export async function setAiModel(model: string): Promise<void> {
  await setSetting(MODEL_SETTING, model.trim());
}

/**
 * Verify a key works by making a minimal (1-token) request. Returns a friendly
 * error rather than throwing, so the GUI can reject an invalid key on save.
 */
export async function validateAnthropicKey(
  key: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const client = anthropicClient(key);
    await client.messages.create({
      model: await getAiModel(),
      max_tokens: 1,
      messages: [{ role: "user", content: "ping" }],
    });
    return { ok: true };
  } catch (e: any) {
    const status = e?.status;
    if (status === 401) return { ok: false, error: "That key was rejected (401 unauthorized)." };
    if (status === 404)
      return { ok: false, error: "The key is valid but the selected model isn't available to it." };
    return { ok: false, error: e?.message ? `Key test failed: ${e.message}` : "Key test failed." };
  }
}

// --- Provider abstraction ----------------------------------------------------
//
// Ask, writing assist, and proofreading all speak through chatComplete(),
// which dispatches to the configured provider:
//   - "anthropic" (default): the Anthropic Messages API, as always.
//   - "openai": any OpenAI-compatible /v1/chat/completions endpoint — OpenAI
//     itself, an Azure gateway, or a local engine (Ollama, LM Studio, vLLM)
//     via a custom base URL. The API key is optional for local engines.
// Mirrors the provider pattern semantic search already uses (embeddings.ts).

export type AiProvider = "anthropic" | "openai";

const PROVIDER_SETTING = "ai_provider";
const OPENAI_URL_SETTING = "ai_openai_base_url";
const OPENAI_KEY_SETTING = "ai_openai_api_key"; // sealed (SENSITIVE_SETTINGS)
const OPENAI_MODEL_SETTING = "ai_openai_model";

export const OPENAI_DEFAULT_URL = "https://api.openai.com/v1/chat/completions";

export interface AiProviderConfig {
  provider: AiProvider;
  /** OpenAI-compatible endpoint (full URL to /v1/chat/completions). */
  openaiBaseUrl: string;
  openaiKeySet: boolean;
  openaiModel: string;
}

export async function getAiProvider(): Promise<AiProvider> {
  if (testAi?.provider) return testAi.provider;
  return (await getSetting(PROVIDER_SETTING)) === "openai" ? "openai" : "anthropic";
}

/** The stored OpenAI-compatible key (server-side only — for calls/validation). */
export async function getOpenAiKey(): Promise<string> {
  return (await getSetting(OPENAI_KEY_SETTING))?.trim() || "";
}

export async function getAiProviderConfig(): Promise<AiProviderConfig> {
  const [provider, url, key, model] = await Promise.all([
    getAiProvider(),
    getSetting(OPENAI_URL_SETTING),
    getSetting(OPENAI_KEY_SETTING),
    getSetting(OPENAI_MODEL_SETTING),
  ]);
  return {
    provider,
    openaiBaseUrl: url?.trim() || OPENAI_DEFAULT_URL,
    openaiKeySet: Boolean(key?.trim()),
    openaiModel: model?.trim() || "",
  };
}

export async function saveAiProviderConfig(patch: {
  provider?: string;
  openaiBaseUrl?: string;
  openaiApiKey?: string; // "" clears
  openaiModel?: string;
}): Promise<void> {
  if (patch.provider !== undefined) {
    await setSetting(PROVIDER_SETTING, patch.provider === "openai" ? "openai" : "anthropic");
  }
  if (patch.openaiBaseUrl !== undefined) await setSetting(OPENAI_URL_SETTING, patch.openaiBaseUrl.trim());
  if (patch.openaiApiKey !== undefined) await setSetting(OPENAI_KEY_SETTING, patch.openaiApiKey.trim());
  if (patch.openaiModel !== undefined) await setSetting(OPENAI_MODEL_SETTING, patch.openaiModel.trim());
}

/** Whether the configured provider is ready to answer. */
export async function aiAvailable(): Promise<boolean> {
  const provider = await getAiProvider();
  if (provider === "anthropic") return Boolean(await getAnthropicKey());
  const cfg = await getAiProviderConfig();
  // Local engines need no key — a base URL and model are enough.
  return Boolean(cfg.openaiBaseUrl && cfg.openaiModel);
}

/**
 * One chat turn through the configured provider. Returns the assistant's
 * text; throws on transport/provider errors (callers degrade gracefully).
 */
export async function chatComplete(input: {
  system: string;
  user: string;
  /** The visible reply's budget; a current model gets thinking headroom on top. */
  maxTokens: number;
  /**
   * How hard a current model thinks (1.20.0): low for summaries and quick
   * answers, medium for drafts, high for research. Set per task, never left
   * to the model's default. Ignored by legacy models and other providers.
   */
  effort?: AiEffort;
  /**
   * 1.22.0: which feature asks (lib/plan-shared AiFeature), for a CompassDocs
   * Cloud workspace's AI allowance. Only a request on the platform's key
   * (getAiKeySource "platform", Anthropic) is the plan's: it is admitted
   * against the month's cap with its most it can cost reserved (refused
   * with AiPausedError while the cap is reached), then settled at its
   * tokens' price (lib/plan-usage admitAi/settleAi). An admin's own key or
   * another provider is never capped or counted.
   */
  feature?: AiFeature;
  /** Who asked, for the ledger. */
  userId?: number | null;
  /**
   * 1.23.0: told what the request used once it is known (the Help Center
   * assistant settles its own monthly cap with it, whatever the key or
   * provider); null when a request failed before any answer, or when the
   * provider reported no usage. Never throws into the caller.
   */
  onUsage?: (usage: { model: string; tokens: { input: number; output: number; cacheRead: number; cacheWrite: number } } | null) => void;
}): Promise<string> {
  metric("ai_requests");
  const provider = await getAiProvider();

  if (provider === "anthropic") {
    const apiKey = await getAnthropicKey();
    if (!apiKey) throw new Error("No Anthropic API key configured.");
    const client = anthropicClient(apiKey);
    const model = await getAiModel();
    const profile = modelProfile(model);
    const effort = input.effort ?? "medium";
    // 1.22.0: the plan's AI, on the platform's key only (never self-hosted): admitted with its most it can
    // cost reserved (the prompt at ~3 characters a token, and the whole output budget), settled after.
    const plan = isCloud() && (await getAiKeySource()) === "platform" ? await import("./plan-usage") : null;
    const ticket = plan
      ? await plan.admitAi({
          feature: input.feature ?? "ask",
          userId: input.userId ?? null,
          model,
          reserveUsd: estimateCostUsd(model, {
            input: Math.ceil((input.system.length + input.user.length) / 3),
            output: input.maxTokens + (profile.current ? thinkingHeadroom(effort) : 0),
            cacheRead: 0,
            cacheWrite: 0,
          }),
        })
      : null;
    let settled = false;
    const record = (m: string, u: AnthropicUsage) => {
      settled = true;
      try {
        input.onUsage?.(
          u ? { model: m, tokens: { input: Number(u.input_tokens ?? 0) || 0, output: Number(u.output_tokens ?? 0) || 0, cacheRead: Number(u.cache_read_input_tokens ?? 0) || 0, cacheWrite: Number(u.cache_creation_input_tokens ?? 0) || 0 } } : null
        );
      } catch {
        /* the caller's ledger is its own */
      }
      if (!plan || ticket === null) return;
      void plan.settleAi(
        ticket,
        u
          ? { model: m, tokens: { input: Number(u.input_tokens ?? 0) || 0, output: Number(u.output_tokens ?? 0) || 0, cacheRead: Number(u.cache_read_input_tokens ?? 0) || 0, cacheWrite: Number(u.cache_creation_input_tokens ?? 0) || 0 } }
          : null
      );
    };
    try {
      return await anthropicTurn(client, model, profile, effort, input, record);
    } finally {
      // A request that failed before any answer: nothing known was used, the reservation goes.
      if (!settled) record(model, null);
    }
  }
  try {
    const text = await openAiTurn(input);
    // An admin's own endpoint reports no price we know: the caller keeps what it reserved.
    try {
      input.onUsage?.(null);
    } catch {
      /* the caller's ledger is its own */
    }
    return text;
  } catch (e) {
    try {
      input.onUsage?.(null);
    } catch {
      /* the caller's ledger is its own */
    }
    throw e;
  }
}

/** One Anthropic request; `record` gets the response's usage as soon as there is one (a refusal's too). */
async function anthropicTurn(
  client: Anthropic,
  model: string,
  profile: ReturnType<typeof modelProfile>,
  effort: AiEffort,
  input: { system: string; user: string; maxTokens: number },
  record: (model: string, usage: AnthropicUsage) => void
): Promise<string> {
  {
    if (!profile.current) {
      // A stored older model: the request exactly as before 1.20.0.
      const response = await client.messages.create({
        model,
        max_tokens: input.maxTokens,
        system: input.system,
        messages: [{ role: "user", content: input.user }],
      });
      record(model, response.usage);
      if (response.stop_reason === "refusal") throw new AiRefusalError();
      return response.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
    }
    // Current models: adaptive thinking (the only mode they take), an explicit
    // effort, no sampling parameters, no prefill; streamed so a long proofread
    // never meets an HTTP timeout. Opus 5.5 and Sonnet 5.5 retry a classifier
    // decline on Anthropic's recommended model (fallbacks: "default").
    const stream = client.beta.messages.stream({
      model,
      max_tokens: input.maxTokens + thinkingHeadroom(effort),
      thinking: { type: "adaptive" },
      output_config: { effort },
      system: input.system,
      messages: [{ role: "user", content: input.user }],
      ...(profile.fallbacks ? { betas: [FALLBACK_BETA], fallbacks: "default" as const } : {}),
    });
    const message = await stream.finalMessage();
    record(model, message.usage);
    // Check the stop reason before reading content: a refusal's partial text is not an answer.
    if (message.stop_reason === "refusal") throw new AiRefusalError();
    return message.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
  }
}

/** The token counts on an Anthropic response (classic and beta). */
type AnthropicUsage = { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null } | null | undefined;

/** The OpenAI-compatible provider (an admin's own endpoint: never the plan's). */
async function openAiTurn(input: { system: string; user: string; maxTokens: number }): Promise<string> {
  // OpenAI-compatible chat completions.
  const cfg = await getAiProviderConfig();
  if (!cfg.openaiModel) throw new Error("No model configured for the OpenAI-compatible provider.");
  const key = (await getSetting(OPENAI_KEY_SETTING))?.trim();
  // safeFetch blocks SSRF targets (loopback, link-local/cloud-metadata,
  // private ranges per policy) and re-checks redirects — the endpoint URL is
  // admin-set but this call fires for lower-privilege users.
  const res = await safeFetch(cfg.openaiBaseUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
    },
    body: JSON.stringify({
      model: cfg.openaiModel,
      max_tokens: input.maxTokens,
      messages: [
        { role: "system", content: input.system },
        { role: "user", content: input.user },
      ],
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error(`Chat endpoint returned ${res.status}: ${detail}`);
  }
  const data: any = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== "string") throw new Error("Chat endpoint returned no message content.");
  return text.trim();
}

/**
 * Verify an OpenAI-compatible endpoint with a tiny request, using the given
 * values (not yet saved). Friendly errors for the GUI.
 */
export async function validateOpenAiEndpoint(input: {
  baseUrl: string;
  apiKey?: string;
  model: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!/^https?:\/\//.test(input.baseUrl)) {
    return { ok: false, error: "The base URL must start with http:// or https://." };
  }
  if (!input.model.trim()) return { ok: false, error: "A model name is required." };
  try {
    const res = await safeFetch(input.baseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(input.apiKey ? { Authorization: `Bearer ${input.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: input.model.trim(),
        max_tokens: 1,
        messages: [{ role: "user", content: "ping" }],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 401) return { ok: false, error: "The endpoint rejected the key (401 unauthorized)." };
    if (res.status === 404)
      return { ok: false, error: "404 from the endpoint — check the URL includes the full path (…/v1/chat/completions) and the model name exists." };
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 200);
      return { ok: false, error: `The endpoint returned ${res.status}. ${detail}` };
    }
    const data: any = await res.json().catch(() => null);
    if (typeof data?.choices?.[0]?.message?.content !== "string") {
      return { ok: false, error: "The endpoint responded but not in OpenAI chat-completions format." };
    }
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: `Could not reach the endpoint: ${e?.message || "network error"}` };
  }
}
