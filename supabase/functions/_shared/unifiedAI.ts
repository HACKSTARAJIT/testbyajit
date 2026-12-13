// Unified AI Service — routes every PRACTICE WITH AJIT AI call through Google Gemini (primary)
// with automatic silent failover to Groq → OpenRouter → NVIDIA NIM. New providers
// can be registered by adding to the PROVIDERS array below.

//
// Never called directly from the frontend. Only Supabase Edge Functions import this.
// API keys are read from environment secrets and never leave this module.

import { createClient } from "npm:@supabase/supabase-js@2";

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: any;
};

export type ChatCompletionRequest = {
  model?: string;                       // canonical model id (e.g. "google/gemini-2.5-flash")
  messages: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
  response_format?: { type: "json_object" | "text" };
  // any extra provider-passthrough fields
  [key: string]: any;
};

// Normalized OpenAI-shaped response — every AI feature gets this shape
// regardless of which provider actually served the request.
export type ChatCompletionResponse = {
  id: string;
  provider: string;                     // internal; safe to expose (not the raw endpoint)
  model: string;
  choices: Array<{
    index: number;
    message: { role: "assistant"; content: string };
    finish_reason: string | null;
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
};

type ProviderConfig = {
  name: string;
  endpoint: string | ((model: string, apiKey: string) => string);
  envKey: string;                       // env var name for its API key
  auth?: "bearer" | "query_key";
  extraHeaders?: (apiKey: string) => Record<string, string>;
  // Translate a canonical model id to whatever this provider accepts.
  mapModel: (canonical: string, body?: ChatCompletionRequest) => string;
  // Some providers reject unknown fields — strip them here.
  transformBody?: (body: ChatCompletionRequest) => Record<string, any>;
  normalizeResponse?: (data: any, requestedModel: string) => ChatCompletionResponse;
  supports?: (body: ChatCompletionRequest) => boolean;
};

function contentToPlainText(content: any): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((part) => {
    if (typeof part === "string") return part;
    if (part?.type === "text") return part.text ?? "";
    return "";
  }).join("\n");
}

function dataUriToInlineData(uri: string): { inlineData: { mimeType: string; data: string } } | null {
  const match = uri.match(/^data:([^;,]+);base64,(.*)$/s);
  if (!match) return null;
  return { inlineData: { mimeType: match[1], data: match[2] } };
}

function openAiContentToGeminiParts(content: any): any[] {
  if (typeof content === "string") return [{ text: content }];
  if (!Array.isArray(content)) return [{ text: String(content ?? "") }];
  const parts: any[] = [];
  for (const part of content) {
    if (typeof part === "string") { parts.push({ text: part }); continue; }
    if (part?.type === "text") { parts.push({ text: part.text ?? "" }); continue; }
    if (part?.type === "image_url") {
      const url = typeof part.image_url === "string" ? part.image_url : part.image_url?.url;
      const inline = typeof url === "string" ? dataUriToInlineData(url) : null;
      if (inline) parts.push(inline);
      else if (url) parts.push({ text: `[Image URL: ${url}]` });
      continue;
    }
    if (part?.type === "file") {
      const fileData = part.file?.file_data ?? part.file?.data ?? part.file_data;
      const inline = typeof fileData === "string" ? dataUriToInlineData(fileData) : null;
      if (inline) parts.push(inline);
      else parts.push({ text: `[Attached file: ${part.file?.filename ?? "document"}]` });
    }
  }
  return parts.length ? parts : [{ text: "" }];
}

function hasPdfFile(body: ChatCompletionRequest): boolean {
  return body.messages.some((m) => Array.isArray(m.content) && m.content.some((part: any) =>
    part?.type === "file" && typeof part?.file?.file_data === "string" && part.file.file_data.startsWith("data:application/pdf;base64,"),
  ));
}

function hasMedia(body: ChatCompletionRequest): boolean {
  return body.messages.some((m) => Array.isArray(m.content) && m.content.some((part: any) =>
    part?.type === "image_url" || part?.type === "file",
  ));
}

function toGeminiNativeBody(body: ChatCompletionRequest): Record<string, any> {
  const systemParts: any[] = [];
  const contents: any[] = [];
  for (const message of body.messages) {
    if (message.role === "system") {
      const text = contentToPlainText(message.content);
      if (text.trim()) systemParts.push({ text });
      continue;
    }
    contents.push({
      role: message.role === "assistant" ? "model" : "user",
      parts: openAiContentToGeminiParts(message.content),
    });
  }

  const generationConfig: Record<string, any> = {};
  if (typeof body.temperature === "number") generationConfig.temperature = body.temperature;
  if (typeof body.max_tokens === "number") generationConfig.maxOutputTokens = body.max_tokens;
  if (body.response_format?.type === "json_object") generationConfig.responseMimeType = "application/json";

  return {
    ...(systemParts.length ? { systemInstruction: { parts: systemParts } } : {}),
    contents,
    ...(Object.keys(generationConfig).length ? { generationConfig } : {}),
  };
}

function normalizeGeminiNative(data: any, requestedModel: string): ChatCompletionResponse {
  const candidate = data?.candidates?.[0] ?? {};
  const parts = candidate?.content?.parts ?? [];
  const content = Array.isArray(parts) ? parts.map((p: any) => p?.text ?? "").join("") : "";
  return {
    id: data?.responseId ?? crypto.randomUUID(),
    provider: "gemini",
    model: requestedModel,
    choices: [{
      index: 0,
      message: { role: "assistant", content },
      finish_reason: candidate?.finishReason ?? null,
    }],
    usage: data?.usageMetadata ? {
      prompt_tokens: data.usageMetadata.promptTokenCount,
      completion_tokens: data.usageMetadata.candidatesTokenCount,
      total_tokens: data.usageMetadata.totalTokenCount,
    } : undefined,
  };
}

function stripPdfPartsForTextProviders(body: ChatCompletionRequest): Record<string, any> {
  const clone = structuredClone(body);
  clone.messages = clone.messages.map((m) => {
    if (!Array.isArray(m.content)) return m;
    return {
      ...m,
      content: m.content.map((part: any) => part?.type === "file"
        ? { type: "text", text: "[PDF attachment omitted because this backup provider cannot read PDF files directly.]" }
        : part),
    };
  });
  return clone;
}

// ─── Provider registry ────────────────────────────────────────────────────────
// Add new providers (Claude, OpenAI, DeepSeek …) by pushing here.
// Ordering = priority (index 0 is primary).
const PROVIDERS: ProviderConfig[] = [
  {
    name: "gemini",
    endpoint: (model, apiKey) => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    envKey: "GEMINI_API_KEY",
    auth: "query_key",
    // Verified live against the configured Gemini key (2026-08): the 2.5 family is
    // retired for new keys, so canonical ids are remapped onto live 3.x models.
    mapModel: (m) => {
      const lower = (m || "").toLowerCase();
      const bare = lower.includes("/") ? lower.split("/").pop()! : lower;
      if (!bare) return "gemini-3.6-flash";
      if (bare.includes("flash-lite") || bare.includes("lite") || bare.includes("nano") || bare.includes("mini")) {
        return "gemini-3.1-flash-lite";
      }
      if (bare.includes("pro")) return "gemini-pro-latest";
      if (bare.startsWith("gemini-3")) return bare;   // already a live 3.x id
      return "gemini-3.6-flash";
    },
    transformBody: toGeminiNativeBody,
    normalizeResponse: normalizeGeminiNative,
  },
  {
    name: "groq",
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
    envKey: "GROQ_API_KEY",
    // Verified live (2026-08): the llama-3.x chat models are no longer served on
    // this Groq account; gpt-oss is the current text pool.
    mapModel: (m) => {
      const lower = (m || "").toLowerCase();
      if (lower.includes("flash-lite") || lower.includes("nano") || lower.includes("mini") || lower.includes("8b")) {
        return "openai/gpt-oss-20b";
      }
      return "openai/gpt-oss-120b";
    },
    // Groq's available pool here is text-only — let image/PDF work fall through.
    supports: (body) => !hasPdfFile(body) && !hasMedia(body),
  },
  {
    name: "openrouter",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
    envKey: "OPENROUTER_API_KEY",
    extraHeaders: () => ({
      "HTTP-Referer": "https://ajit360.lovable.app",
      "X-Title": "PRACTICE WITH AJIT",
    }),
    mapModel: (m) => m || "google/gemini-2.5-flash",
  },
  {
    name: "nvidia",
    endpoint: "https://integrate.api.nvidia.com/v1/chat/completions",
    envKey: "NVIDIA_API_KEY",
    // Verified live (2026-08): llama-3.3-70b-instruct is EOL on NIM; the nemotron-3
    // family is what this account can actually serve.
    mapModel: (m) => {
      const lower = (m || "").toLowerCase();
      if (lower.includes("flash-lite") || lower.includes("nano") || lower.includes("mini")) {
        return "nvidia/nemotron-3-nano-30b-a3b";
      }
      return "nvidia/nemotron-3-super-120b-a12b";
    },
    transformBody: (body) => {
      // NVIDIA NIM rejects response_format json_object on some models — drop it and
      // rely on the prompt to enforce JSON.
      const { response_format, ...rest } = stripPdfPartsForTextProviders(body);
      return rest;
    },
    // Text-only pool on this account.
    supports: (body) => !hasPdfFile(body) && !hasMedia(body),
  },

];


// ─── Health tracking ──────────────────────────────────────────────────────────
// In-memory per-worker; cheap and good enough. If a provider fails, quarantine
// it for a short cool-down so the next request skips it and goes straight to
// the next healthy provider. When cool-down expires we probe it again.
type Health = { healthyUntil: number; failing: boolean };
const health = new Map<string, Health>();
const COOLDOWN_MS = 60_000;

function isHealthy(name: string): boolean {
  const h = health.get(name);
  if (!h) return true;
  if (!h.failing) return true;
  if (Date.now() >= h.healthyUntil) {
    // cool-down over; treat as healthy again
    health.set(name, { healthyUntil: 0, failing: false });
    return true;
  }
  return false;
}
function markHealthy(name: string) {
  health.set(name, { healthyUntil: 0, failing: false });
}
function markUnhealthy(name: string) {
  health.set(name, { healthyUntil: Date.now() + COOLDOWN_MS, failing: true });
}

// ─── In-flight dedup ──────────────────────────────────────────────────────────
// Prevents duplicate Analyze requests within the same worker firing twice.
const inflight = new Map<string, Promise<ChatCompletionResponse>>();

// ─── Logging (internal only, never surfaced to the client) ────────────────────
async function logCall(row: {
  provider: string;
  fallback_used: boolean;
  retry_count: number;
  response_time_ms: number;
  status: string;
  error_code: string | null;
  model: string | null;
  feature: string | null;
}) {
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return;
    const admin = createClient(url, key);
    await admin.from("ai_provider_logs").insert(row);
  } catch (_) { /* never let logging break the request */ }
}

// ─── Retry helpers ────────────────────────────────────────────────────────────
const RETRYABLE_STATUSES = new Set([402, 429, 500, 502, 503, 504]);
const MAX_RETRIES_PER_PROVIDER = 2;

async function callProvider(
  p: ProviderConfig,
  apiKey: string,
  body: ChatCompletionRequest,
  timeoutMs: number,
): Promise<{ ok: true; data: any; status: number } | { ok: false; status: number; error: string; retryable: boolean }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const model = p.mapModel(body.model ?? "", body);
    const endpoint = typeof p.endpoint === "function" ? p.endpoint(model, apiKey) : p.endpoint;
    const transformed = p.transformBody ? p.transformBody(body) : body;
    const outBody = {
      ...transformed,
      ...(p.auth === "query_key" ? {} : { model }),
    };
    const res = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(p.auth === "query_key" ? {} : { Authorization: `Bearer ${apiKey}` }),
        ...(p.extraHeaders ? p.extraHeaders(apiKey) : {}),
      },
      body: JSON.stringify(outBody),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return {
        ok: false,
        status: res.status,
        error: text.slice(0, 300),
        retryable: RETRYABLE_STATUSES.has(res.status),
      };
    }
    const data = await res.json();
    return { ok: true, data, status: res.status };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // network / abort / timeout — always retryable
    return { ok: false, status: 0, error: msg, retryable: true };
  } finally {
    clearTimeout(timer);
  }
}

function normalize(p: ProviderConfig, data: any, requestedModel: string): ChatCompletionResponse {
  if (p.normalizeResponse) return p.normalizeResponse(data, requestedModel);
  const choices = Array.isArray(data?.choices) ? data.choices : [];
  return {
    id: data?.id ?? crypto.randomUUID(),
    provider: p.name,
    model: data?.model ?? requestedModel,
    choices: choices.map((c: any, i: number) => ({
      index: c.index ?? i,
      message: {
        role: "assistant",
        content: typeof c?.message?.content === "string"
          ? c.message.content
          : (Array.isArray(c?.message?.content)
              ? c.message.content.map((p: any) => p?.text ?? "").join("")
              : ""),
      },
      finish_reason: c?.finish_reason ?? null,
    })),
    usage: data?.usage,
  };
}

// ─── Public API ───────────────────────────────────────────────────────────────
export type ChatOptions = {
  feature?: string;         // for logging only ("analyze-mock-test", etc.)
  dedupKey?: string;        // if set, in-flight identical calls share a promise
  timeoutMs?: number;       // per-attempt timeout (default 90s)
  overallTimeoutMs?: number;
  maxRetriesPerProvider?: number;
  maxProviders?: number;
};

export async function chatCompletion(
  body: ChatCompletionRequest,
  opts: ChatOptions = {},
): Promise<ChatCompletionResponse> {
  const dedupKey = opts.dedupKey;
  if (dedupKey && inflight.has(dedupKey)) {
    return inflight.get(dedupKey)!;
  }
  const promise = _run(body, opts);
  if (dedupKey) {
    inflight.set(dedupKey, promise);
    promise.then(
      () => inflight.delete(dedupKey),
      () => inflight.delete(dedupKey),
    );
  }
  return promise;
}

async function _run(body: ChatCompletionRequest, opts: ChatOptions): Promise<ChatCompletionResponse> {
  const timeoutMs = opts.timeoutMs ?? 90_000;
  const deadline = Date.now() + (opts.overallTimeoutMs ?? 0);
  const feature = opts.feature ?? null;
  const requestedModel = body.model ?? "";
  const started = Date.now();

  // Try each registered provider in order, skipping the ones currently cooling down.
  const ordered = PROVIDERS.slice().sort((a, b) => {
    // Healthy providers first, otherwise keep declared order.
    return (isHealthy(a.name) ? 0 : 1) - (isHealthy(b.name) ? 0 : 1);
  }).slice(0, opts.maxProviders ?? PROVIDERS.length);
  const maxRetriesPerProvider = opts.maxRetriesPerProvider ?? MAX_RETRIES_PER_PROVIDER;

  let lastError = "AI service is temporarily unavailable. Please try again later.";
  let lastCode: string | null = null;
  let sawProviderFailure = false;
  let fallbackUsed = false;
  let totalRetries = 0;

  for (let i = 0; i < ordered.length; i++) {
    const p = ordered[i];
    if (p.supports && !p.supports(body)) {
      if (!sawProviderFailure && !lastCode) lastCode = `unsupported_${p.name}`;
      continue;
    }
    const apiKey = Deno.env.get(p.envKey);
    if (!apiKey) {
      if (!sawProviderFailure && !lastCode) lastCode = `missing_${p.envKey}`;
      continue;
    }
    if (i > 0) fallbackUsed = true;

    for (let attempt = 0; attempt <= maxRetriesPerProvider; attempt++) {
      if (opts.overallTimeoutMs && Date.now() >= deadline) {
        lastCode = "timeout";
        lastError = "AI request exceeded the safe processing window";
        break;
      }
      const remaining = opts.overallTimeoutMs ? Math.max(1_000, deadline - Date.now() - 500) : timeoutMs;
      const result = await callProvider(p, apiKey, body, Math.min(timeoutMs, remaining));
      if (result.ok) {
        markHealthy(p.name);
        const normalized = normalize(p, result.data, requestedModel);
        logCall({
          provider: p.name,
          fallback_used: fallbackUsed,
          retry_count: totalRetries,
          response_time_ms: Date.now() - started,
          status: "success",
          error_code: null,
          model: requestedModel || null,
          feature,
        });
        return normalized;
      }
      sawProviderFailure = true;
      lastError = result.error || `HTTP ${result.status}`;
      lastCode = `${p.name}_${result.status}`;
      console.error("AI provider failed", {
        provider: p.name,
        status: result.status,
        retryable: result.retryable,
        attempt: attempt + 1,
        feature,
        error: lastError.slice(0, 500),
      });
      totalRetries++;
      if (!result.retryable) break;                // terminal for this provider → move on
      if (attempt < maxRetriesPerProvider) {
        const backoff = 400 * Math.pow(2, attempt); // 400ms, 800ms
        await new Promise((r) => setTimeout(r, backoff));
      }
    }
    markUnhealthy(p.name);
    // fall through to next provider
  }

  logCall({
    provider: ordered[0]?.name ?? "none",
    fallback_used: fallbackUsed,
    retry_count: totalRetries,
    response_time_ms: Date.now() - started,
    status: "failed",
    error_code: lastCode,
    model: requestedModel || null,
    feature,
  });

  const friendly = new Error("AI service is temporarily unavailable. Please try again later.");
  (friendly as any).code = lastCode;
  (friendly as any).internal = lastError;
  throw friendly;
}

// ─── Drop-in fetch replacement ────────────────────────────────────────────────
// Returns a Response-like object so existing code that reads `.ok`, `.status`,
// `.json()`, `.text()` continues to work without any parsing changes.
// Usage: `const res = await unifiedFetch({ body: {...}, feature: "..." });`
export type UnifiedFetchInit = {
  body: ChatCompletionRequest;
  feature?: string;
  dedupKey?: string;
  timeoutMs?: number;
  overallTimeoutMs?: number;
  maxRetriesPerProvider?: number;
  maxProviders?: number;
};

export async function unifiedFetch(init: UnifiedFetchInit): Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<any>;
  text: () => Promise<string>;
}> {
  try {
    const data = await chatCompletion(init.body, {
      feature: init.feature,
      dedupKey: init.dedupKey,
      timeoutMs: init.timeoutMs,
      overallTimeoutMs: init.overallTimeoutMs,
      maxRetriesPerProvider: init.maxRetriesPerProvider,
      maxProviders: init.maxProviders,
    });
    return {
      ok: true,
      status: 200,
      json: async () => data,
      text: async () => JSON.stringify(data),
    };
  } catch (e) {
    const err = e as Error & { code?: string; internal?: string };
    const body = JSON.stringify({ error: err.message, code: err.code ?? null });
    return {
      ok: false,
      status: 503,
      json: async () => ({ error: err.message }),
      text: async () => body,
    };
  }
}

/** Native streaming for the in-test teacher; preserves the existing provider registry.
 * Never replay after any provider has accepted generation or delivered content. */
export async function* streamTeacherCompletion(body: ChatCompletionRequest, signal: AbortSignal): AsyncGenerator<string> {
  const ordered = PROVIDERS.slice().sort((a, b) => Number(!isHealthy(a.name)) - Number(!isHealthy(b.name)));
  for (const provider of ordered) {
    if (provider.supports && !provider.supports(body)) continue;
    const key = Deno.env.get(provider.envKey);
    if (!key) continue;
    const model = provider.mapModel(body.model ?? "", body);
    const base = typeof provider.endpoint === "function" ? provider.endpoint(model, key) : provider.endpoint;
    const endpoint = provider.name === "gemini" ? base.replace(":generateContent?", ":streamGenerateContent?") + "&alt=sse" : base;
    const transformed = provider.transformBody ? provider.transformBody(body) : body;
    const response = await fetch(endpoint, { method: "POST", signal,
      headers: { "Content-Type": "application/json", ...(provider.auth === "query_key" ? {} : { Authorization: `Bearer ${key}` }),
        ...(provider.extraHeaders?.(key) ?? {}) },
      body: JSON.stringify({ ...transformed, ...(provider.auth === "query_key" ? {} : { model, stream: true }) }) });
    if (!response.ok) {
      await response.body?.cancel();
      markUnhealthy(provider.name);
      void logCall({ provider: provider.name, fallback_used: provider !== ordered[0], retry_count: 0, response_time_ms: 0,
        status: "failed", error_code: `http_${response.status}`, model, feature: "ai-teacher" });
      // Only explicit request rejections can fall through; ambiguous failures are not replayed.
      if ([400, 401, 403, 404, 429].includes(response.status)) continue;
      throw new Error(`AI provider could not complete the request (HTTP ${response.status}). Please retry explicitly.`);
    }
    if (!response.body) throw new Error("AI provider returned no stream.");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "", delivered = false;
    const parse = (line: string) => {
      if (!line.startsWith("data:")) return "";
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") return "";
      const event = JSON.parse(data);
      if (event.error) throw new Error("AI provider reported an error during generation.");
      if (event.promptFeedback?.blockReason || event.candidates?.[0]?.finishReason === "SAFETY") throw new Error("The AI provider declined this request.");
      return provider.name === "gemini"
        ? (event.candidates?.[0]?.content?.parts ?? []).filter((part: { thought?: boolean }) => !part.thought).map((part: { text?: string }) => part.text ?? "").join("")
        : event.choices?.[0]?.delta?.content ?? "";
    };
    try {
      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const lines = buffer.split("\n"); buffer = lines.pop() ?? "";
        for (const line of lines) { const text = parse(line); if (text) { delivered = true; yield text; } }
        if (done) { if (buffer) { const text = parse(buffer); if (text) { delivered = true; yield text; } } break; }
      }
      if (!delivered) throw new Error("AI returned an empty response. Please retry explicitly.");
      markHealthy(provider.name);
      void logCall({ provider: provider.name, fallback_used: provider !== ordered[0], retry_count: 0, response_time_ms: 0,
        status: "success", error_code: null, model, feature: "ai-teacher" });
      return;
    } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
  }
  throw new Error("No configured AI provider is currently available. Please try again later.");
}
