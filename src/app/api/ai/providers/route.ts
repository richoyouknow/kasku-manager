import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  AI_MASTER_PROVIDER_KEY,
  getAiMasterEnabled,
  getEnvGeminiProvider,
  listConfiguredProviders,
  maskApiKey,
  SupportedAiProvider,
} from "@/lib/ai-router";

const VALID_PROVIDERS: SupportedAiProvider[] = [
  "gemini",
  "groq",
  "openrouter",
  "custom",
];

function serializeProvider(p: Awaited<ReturnType<typeof listConfiguredProviders>>[number]) {
  return {
    id: p.id,
    providerName: p.providerName as SupportedAiProvider,
    modelId: p.modelId,
    apiKeyMasked: maskApiKey(p.apiKey),
    hasApiKey: Boolean(p.apiKey.trim()),
    baseUrl: p.baseUrl,
    priorityOrder: p.priorityOrder,
    isActive: p.isActive,
    lastError: p.lastError,
    lastErrorAt: p.lastErrorAt ? p.lastErrorAt.toISOString() : null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

function getDbErrorMessage(error: unknown, fallback: string): string {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  if (
    msg.includes("Can't reach database server") ||
    msg.includes("P1001") ||
    msg.includes("ECONNREFUSED")
  ) {
    return "Database MySQL (localhost:3306) tidak dapat dijangkau. Pastikan MySQL di Laragon sudah menyala (Start All).";
  }
  return fallback;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const statusOnly = searchParams.get("statusOnly") === "true";

    const [masterEnabled, providers] = await Promise.all([
      getAiMasterEnabled(),
      listConfiguredProviders(),
    ]);

    const envGemini = getEnvGeminiProvider();
    const activeCount =
      providers.filter((p) => p.isActive).length + (envGemini ? 1 : 0);
    const aiAvailable = masterEnabled && activeCount > 0;

    if (statusOnly) {
      return NextResponse.json({
        masterEnabled,
        activeCount,
        aiAvailable,
        envGeminiConfigured: Boolean(envGemini),
      });
    }

    return NextResponse.json({
      masterEnabled,
      activeCount,
      aiAvailable,
      envGeminiConfigured: Boolean(envGemini),
      envGeminiModel: envGemini?.modelId ?? null,
      providers: providers.map(serializeProvider),
    });
  } catch (error) {
    console.error("GET /api/ai/providers error:", error);
    return NextResponse.json(
      { error: getDbErrorMessage(error, "Gagal memuat daftar provider AI.") },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const providerName =
      typeof body?.providerName === "string" ? body.providerName.trim() : "";
    const modelId =
      typeof body?.modelId === "string" ? body.modelId.trim() : "";
    const apiKey =
      typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
    const baseUrl =
      typeof body?.baseUrl === "string" && body.baseUrl.trim()
        ? body.baseUrl.trim()
        : null;
    const isActive =
      typeof body?.isActive === "boolean" ? body.isActive : true;

    if (!VALID_PROVIDERS.includes(providerName as SupportedAiProvider)) {
      return NextResponse.json(
        { error: "Provider harus gemini, groq, openrouter, atau custom." },
        { status: 400 }
      );
    }

    if (!modelId) {
      return NextResponse.json(
        { error: "Model ID wajib diisi." },
        { status: 400 }
      );
    }

    if (providerName !== "custom" && !apiKey) {
      return NextResponse.json(
        { error: "API Key wajib diisi untuk provider ini." },
        { status: 400 }
      );
    }

    if (providerName === "custom" && !baseUrl) {
      return NextResponse.json(
        {
          error:
            "Base URL wajib diisi untuk endpoint custom OpenAI-compatible (misal https://api.example.com/v1).",
        },
        { status: 400 }
      );
    }

    let priorityOrder = Number(body?.priorityOrder);
    if (!Number.isInteger(priorityOrder) || priorityOrder < 1) {
      const maxRow = await prisma.aiProvider.findFirst({
        where: { providerName: { not: AI_MASTER_PROVIDER_KEY } },
        orderBy: { priorityOrder: "desc" },
        select: { priorityOrder: true },
      });
      priorityOrder = (maxRow?.priorityOrder ?? 0) + 1;
    }

    const created = await prisma.aiProvider.create({
      data: {
        providerName,
        modelId,
        apiKey,
        baseUrl,
        priorityOrder,
        isActive,
      },
    });

    return NextResponse.json(
      { provider: serializeProvider(created) },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/ai/providers error:", error);
    return NextResponse.json(
      { error: getDbErrorMessage(error, "Gagal menambahkan provider AI.") },
      { status: 500 }
    );
  }
}
