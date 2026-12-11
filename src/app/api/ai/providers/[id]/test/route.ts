import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  AI_MASTER_PROVIDER_KEY,
  invokeSingleProvider,
} from "@/lib/ai-router";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const provider = await prisma.aiProvider.findUnique({ where: { id } });

    if (!provider || provider.providerName === AI_MASTER_PROVIDER_KEY) {
      return NextResponse.json(
        { error: "Provider AI tidak ditemukan." },
        { status: 404 }
      );
    }

    const result = await invokeSingleProvider(provider, {
      systemPrompt: "Anda adalah pemeriksa konektivitas singkat.",
      messages: [{ role: "user", content: "Balas tepat dengan satu kata: OK" }],
      temperature: 0,
      maxTokens: 16,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          latencyMs: result.latencyMs,
          httpStatus: result.httpStatus,
          error: result.error || "Tes koneksi gagal.",
        },
        { status: 200 }
      );
    }

    return NextResponse.json({
      ok: true,
      latencyMs: result.latencyMs,
      reply: result.text?.slice(0, 120) ?? "OK",
    });
  } catch (error) {
    console.error("POST /api/ai/providers/[id]/test error:", error);
    return NextResponse.json(
      { ok: false, error: "Gagal menguji koneksi provider AI." },
      { status: 500 }
    );
  }
}
