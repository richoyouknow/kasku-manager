import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  AI_MASTER_PROVIDER_KEY,
  maskApiKey,
  SupportedAiProvider,
} from "@/lib/ai-router";

const VALID_PROVIDERS: SupportedAiProvider[] = [
  "gemini",
  "groq",
  "openrouter",
  "custom",
];

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = await prisma.aiProvider.findUnique({ where: { id } });
    if (!existing || existing.providerName === AI_MASTER_PROVIDER_KEY) {
      return NextResponse.json(
        { error: "Provider AI tidak ditemukan." },
        { status: 404 }
      );
    }

    const body = await request.json();
    const updateData: {
      providerName?: string;
      modelId?: string;
      apiKey?: string;
      baseUrl?: string | null;
      priorityOrder?: number;
      isActive?: boolean;
      lastError?: string | null;
      lastErrorAt?: Date | null;
    } = {};

    if (typeof body?.providerName === "string") {
      if (!VALID_PROVIDERS.includes(body.providerName as SupportedAiProvider)) {
        return NextResponse.json(
          { error: "Nama provider tidak valid." },
          { status: 400 }
        );
      }
      updateData.providerName = body.providerName;
    }

    if (typeof body?.modelId === "string") {
      const trimmed = body.modelId.trim();
      if (!trimmed) {
        return NextResponse.json(
          { error: "Model ID tidak boleh kosong." },
          { status: 400 }
        );
      }
      updateData.modelId = trimmed;
    }

    if (typeof body?.apiKey === "string" && body.apiKey.trim()) {
      updateData.apiKey = body.apiKey.trim();
      // Reset catatan error lama saat API key diganti
      updateData.lastError = null;
      updateData.lastErrorAt = null;
    }

    if (body?.baseUrl !== undefined) {
      updateData.baseUrl =
        typeof body.baseUrl === "string" && body.baseUrl.trim()
          ? body.baseUrl.trim()
          : null;
    }

    if (body?.priorityOrder !== undefined) {
      const order = Number(body.priorityOrder);
      if (Number.isInteger(order) && order >= 1) {
        updateData.priorityOrder = order;
      }
    }

    if (typeof body?.isActive === "boolean") {
      updateData.isActive = body.isActive;
    }

    const updated = await prisma.aiProvider.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json({
      provider: {
        id: updated.id,
        providerName: updated.providerName,
        modelId: updated.modelId,
        apiKeyMasked: maskApiKey(updated.apiKey),
        hasApiKey: Boolean(updated.apiKey.trim()),
        baseUrl: updated.baseUrl,
        priorityOrder: updated.priorityOrder,
        isActive: updated.isActive,
        lastError: updated.lastError,
        lastErrorAt: updated.lastErrorAt ? updated.lastErrorAt.toISOString() : null,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("PATCH /api/ai/providers/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui provider AI." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = await prisma.aiProvider.findUnique({ where: { id } });
    if (!existing || existing.providerName === AI_MASTER_PROVIDER_KEY) {
      return NextResponse.json(
        { error: "Provider AI tidak ditemukan." },
        { status: 404 }
      );
    }

    await prisma.aiProvider.delete({ where: { id } });

    return NextResponse.json({
      deleted: true,
      message: "Provider AI berhasil dihapus.",
    });
  } catch (error) {
    console.error("DELETE /api/ai/providers/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus provider AI." },
      { status: 500 }
    );
  }
}
