import { prisma } from "@/lib/prisma";

export const AI_MASTER_PROVIDER_KEY = "__ai_master__";
export const AI_ENV_GEMINI_ID = "__env_gemini__";
export const AI_REQUEST_TIMEOUT_MS = 15_000; // 15 detik sesuai PRD Modul 12

export type SupportedAiProvider = "gemini" | "groq" | "openrouter" | "custom";

export interface AiChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AiGenerateRequest {
  systemPrompt: string;
  messages: AiChatMessage[];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
}

export interface AiProviderAttempt {
  providerId: string;
  providerName: string;
  modelId: string;
  priorityOrder: number;
  ok: boolean;
  httpStatus?: number;
  error?: string;
  latencyMs: number;
}

export interface AiRouterResult {
  ok: boolean;
  disabled?: boolean;
  text?: string;
  usedProvider?: {
    id: string;
    providerName: string;
    modelId: string;
    priorityOrder: number;
  };
  latencyMs?: number;
  attempts: AiProviderAttempt[];
  error?: string;
}

export interface AiProviderRow {
  id: string;
  providerName: string;
  modelId: string;
  apiKey: string;
  baseUrl: string | null;
  priorityOrder: number;
  isActive: boolean;
  lastError: string | null;
  lastErrorAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export async function getAiMasterEnabled(): Promise<boolean> {
  const row = await prisma.aiProvider.findFirst({
    where: { providerName: AI_MASTER_PROVIDER_KEY },
    select: { isActive: true },
  });
  return row ? row.isActive : true;
}

export async function setAiMasterEnabled(enabled: boolean): Promise<boolean> {
  const existing = await prisma.aiProvider.findFirst({
    where: { providerName: AI_MASTER_PROVIDER_KEY },
    select: { id: true },
  });

  if (existing) {
    await prisma.aiProvider.update({
      where: { id: existing.id },
      data: { isActive: enabled },
    });
  } else {
    await prisma.aiProvider.create({
      data: {
        providerName: AI_MASTER_PROVIDER_KEY,
        modelId: "master_toggle",
        apiKey: "",
        priorityOrder: 0,
        isActive: enabled,
      },
    });
  }

  return enabled;
}

export async function listConfiguredProviders(): Promise<AiProviderRow[]> {
  return prisma.aiProvider.findMany({
    where: { providerName: { not: AI_MASTER_PROVIDER_KEY } },
    orderBy: [{ priorityOrder: "asc" }, { createdAt: "asc" }],
  });
}

export function getEnvGeminiProvider(): AiProviderRow | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const modelId = process.env.GEMINI_MODEL_ID?.trim() || "gemini-2.5-flash";
  const epoch = new Date(0);
  return {
    id: AI_ENV_GEMINI_ID,
    providerName: "gemini",
    modelId,
    apiKey,
    baseUrl: null,
    priorityOrder: 999,
    isActive: true,
    lastError: null,
    lastErrorAt: null,
    createdAt: epoch,
    updatedAt: epoch,
  };
}

function resolveBaseUrl(provider: AiProviderRow): string {
  const custom = provider.baseUrl?.trim().replace(/\/+$/, "");
  if (custom) return custom;

  switch (provider.providerName) {
    case "gemini":
      return "https://generativelanguage.googleapis.com/v1beta";
    case "groq":
      return "https://api.groq.com/openai/v1";
    case "openrouter":
      return "https://openrouter.ai/api/v1";
    default:
      return "";
  }
}

async function callGeminiProvider(
  provider: AiProviderRow,
  req: AiGenerateRequest,
  signal: AbortSignal
): Promise<{ text: string; httpStatus: number }> {
  const baseUrl = resolveBaseUrl(provider);
  const url = `${baseUrl}/models/${encodeURIComponent(
    provider.modelId
  )}:generateContent?key=${encodeURIComponent(provider.apiKey)}`;

  const contents = req.messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const payload: Record<string, unknown> = {
    systemInstruction: {
      parts: [{ text: req.systemPrompt }],
    },
    contents,
    generationConfig: {
      temperature: req.temperature ?? 0.2,
      maxOutputTokens: req.maxTokens ?? 1024,
      ...(req.jsonMode ? { responseMimeType: "application/json" } : {}),
    },
  };

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });

  const rawBody = await res.text();
  if (!res.ok) {
    const errMsg = extractErrorMessage(rawBody, res.status);
    throw new ProviderHttpError(res.status, errMsg);
  }

  let json: Record<string, unknown>;
  try {
    json = JSON.parse(rawBody);
  } catch {
    throw new ProviderHttpError(res.status, "Respons Gemini bukan JSON valid.");
  }

  const candidates = json.candidates as
    | Array<{ content?: { parts?: Array<{ text?: string }> } }>
    | undefined;
  const text = (candidates?.[0]?.content?.parts ?? [])
    .map((p) => p.text ?? "")
    .join("")
    .trim();

  if (!text) {
    throw new ProviderHttpError(res.status, "Gemini mengembalikan respons kosong.");
  }

  return { text, httpStatus: res.status };
}

async function callOpenAiCompatibleProvider(
  provider: AiProviderRow,
  req: AiGenerateRequest,
  signal: AbortSignal
): Promise<{ text: string; httpStatus: number }> {
  const baseUrl = resolveBaseUrl(provider);
  if (!baseUrl) {
    throw new ProviderHttpError(
      400,
      "Base URL wajib diisi untuk provider custom OpenAI-compatible."
    );
  }

  const url = baseUrl.endsWith("/chat/completions")
    ? baseUrl
    : `${baseUrl}/chat/completions`;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (provider.apiKey.trim()) {
    headers.Authorization = `Bearer ${provider.apiKey.trim()}`;
  }
  if (provider.providerName === "openrouter") {
    headers["HTTP-Referer"] = "https://kasku.local";
    headers["X-Title"] = "KasKu Finance Tracker";
  }

  const messages = [
    { role: "system", content: req.systemPrompt },
    ...req.messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  const payload: Record<string, unknown> = {
    model: provider.modelId,
    messages,
    temperature: req.temperature ?? 0.2,
    max_tokens: req.maxTokens ?? 1024,
    ...(req.jsonMode ? { response_format: { type: "json_object" } } : {}),
  };

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    signal,
  });

  const rawBody = await res.text();
  if (!res.ok) {
    const errMsg = extractErrorMessage(rawBody, res.status);
    throw new ProviderHttpError(res.status, errMsg);
  }

  let json: Record<string, unknown>;
  try {
    json = JSON.parse(rawBody);
  } catch {
    throw new ProviderHttpError(res.status, "Respons API bukan JSON valid.");
  }

  const choices = json.choices as
    | Array<{ message?: { content?: string } }>
    | undefined;
  const text = choices?.[0]?.message?.content?.trim() ?? "";

  if (!text) {
    throw new ProviderHttpError(res.status, "Model AI mengembalikan teks kosong.");
  }

  return { text, httpStatus: res.status };
}

class ProviderHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function extractErrorMessage(rawBody: string, status: number): string {
  try {
    const parsed = JSON.parse(rawBody);
    const msg =
      parsed?.error?.message ||
      parsed?.message ||
      parsed?.error ||
      rawBody.slice(0, 240);
    if (status === 429) {
      return `HTTP 429 (Rate Limit / Kuota Habis): ${String(msg).slice(0, 220)}`;
    }
    return `HTTP ${status}: ${String(msg).slice(0, 220)}`;
  } catch {
    if (status === 429) {
      return `HTTP 429 (Rate Limit / Kuota Habis): ${rawBody.slice(0, 200)}`;
    }
    return `HTTP ${status}: ${rawBody.slice(0, 200) || "Permintaan gagal"}`;
  }
}

/**
 * Mengeksekusi satu provider dengan timeout 15 detik dan memperbarui lastError/lastErrorAt di DB.
 */
export async function invokeSingleProvider(
  provider: AiProviderRow,
  req: AiGenerateRequest,
  timeoutMs = AI_REQUEST_TIMEOUT_MS
): Promise<{
  ok: boolean;
  text?: string;
  httpStatus?: number;
  error?: string;
  latencyMs: number;
}> {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const result =
      provider.providerName === "gemini"
        ? await callGeminiProvider(provider, req, controller.signal)
        : await callOpenAiCompatibleProvider(provider, req, controller.signal);

    const latencyMs = Date.now() - startedAt;

    // Bersihkan catatan error lama jika provider berhasil merespons
    if (
      provider.id !== AI_ENV_GEMINI_ID &&
      (provider.lastError !== null || provider.lastErrorAt !== null)
    ) {
      await prisma.aiProvider.update({
        where: { id: provider.id },
        data: { lastError: null, lastErrorAt: null },
      });
    }

    return {
      ok: true,
      text: result.text,
      httpStatus: result.httpStatus,
      latencyMs,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    let httpStatus: number | undefined;
    let errorMessage: string;

    if (err instanceof ProviderHttpError) {
      httpStatus = err.status;
      errorMessage = err.message;
    } else if (err instanceof Error && err.name === "AbortError") {
      httpStatus = 408;
      errorMessage = `Timeout melebihi ${Math.round(timeoutMs / 1000)} detik.`;
    } else if (err instanceof Error) {
      errorMessage = err.message.slice(0, 300);
    } else {
      errorMessage = "Kesalahan koneksi ke provider AI.";
    }

    if (provider.id !== AI_ENV_GEMINI_ID) {
      await prisma.aiProvider.update({
        where: { id: provider.id },
        data: {
          lastError: errorMessage,
          lastErrorAt: new Date(),
        },
      });
    }

    return {
      ok: false,
      httpStatus,
      error: errorMessage,
      latencyMs,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Router Multi-Model AI dengan Auto-Fallback berdasarkan priorityOrder.
 * Otomatis beralih ke provider berikutnya saat HTTP 429, kuota habis, error, atau timeout > 15 detik.
 */
export async function runAiWithFallback(
  req: AiGenerateRequest
): Promise<AiRouterResult> {
  const masterEnabled = await getAiMasterEnabled();
  if (!masterEnabled) {
    return {
      ok: false,
      disabled: true,
      attempts: [],
      error:
        "Fitur AI sedang dimatikan melalui sakelar utama di Pengaturan AI (/settings/ai).",
    };
  }

  const activeProviders = await prisma.aiProvider.findMany({
    where: {
      isActive: true,
      providerName: { not: AI_MASTER_PROVIDER_KEY },
    },
    orderBy: [{ priorityOrder: "asc" }, { createdAt: "asc" }],
  });

  const envGemini = getEnvGeminiProvider();
  const providerQueue = envGemini
    ? [...activeProviders, envGemini]
    : activeProviders;

  if (providerQueue.length === 0) {
    return {
      ok: false,
      disabled: true,
      attempts: [],
      error:
        "Belum ada provider AI aktif. Tambahkan API key Gemini, Groq, OpenRouter, atau custom di Pengaturan AI, atau isi GEMINI_API_KEY di .env.",
    };
  }

  const attempts: AiProviderAttempt[] = [];

  for (const provider of providerQueue) {
    const outcome = await invokeSingleProvider(provider, req);

    attempts.push({
      providerId: provider.id,
      providerName: provider.providerName,
      modelId: provider.modelId,
      priorityOrder: provider.priorityOrder,
      ok: outcome.ok,
      httpStatus: outcome.httpStatus,
      error: outcome.error,
      latencyMs: outcome.latencyMs,
    });

    if (outcome.ok && outcome.text) {
      return {
        ok: true,
        text: outcome.text,
        usedProvider: {
          id: provider.id,
          providerName: provider.providerName,
          modelId: provider.modelId,
          priorityOrder: provider.priorityOrder,
        },
        latencyMs: outcome.latencyMs,
        attempts,
      };
    }
  }

  const lastFailure = attempts[attempts.length - 1]?.error ?? "Semua provider gagal.";
  return {
    ok: false,
    attempts,
    error: `Semua provider AI aktif gagal merespons (${attempts.length} percobaan). Error terakhir: ${lastFailure}`,
  };
}

/**
 * Mengekstrak JSON bersih dari output teks model AI (menghapus markdown fence jika ada).
 */
export function extractJsonFromAiText<T = Record<string, unknown>>(
  rawText: string
): T | null {
  const trimmed = rawText.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  try {
    return JSON.parse(candidate) as T;
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}
