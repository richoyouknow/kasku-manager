import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AI_MASTER_PROVIDER_KEY } from "@/lib/ai-router";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const orderedIds = Array.isArray(body?.orderedIds)
      ? body.orderedIds.map((id: unknown) => String(id).trim()).filter(Boolean)
      : [];

    if (orderedIds.length === 0) {
      return NextResponse.json(
        { error: "Daftar urutan provider tidak boleh kosong." },
        { status: 400 }
      );
    }

    await prisma.$transaction(
      orderedIds.map((id: string, index: number) =>
        prisma.aiProvider.updateMany({
          where: {
            id,
            providerName: { not: AI_MASTER_PROVIDER_KEY },
          },
          data: {
            priorityOrder: index + 1,
          },
        })
      )
    );

    return NextResponse.json({
      reordered: true,
      message: "Urutan prioritas fallback berhasil diperbarui.",
    });
  } catch (error) {
    console.error("POST /api/ai/providers/reorder error:", error);
    return NextResponse.json(
      { error: "Gagal mengubah urutan prioritas provider." },
      { status: 500 }
    );
  }
}
