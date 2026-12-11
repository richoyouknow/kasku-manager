import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { GOAL_INCLUDE, serializeGoal } from "@/lib/serializers";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const delta = Number(body?.delta);

    if (!Number.isFinite(delta) || delta === 0) {
      return NextResponse.json(
        { error: "Nominal alokasi atau penarikan tidak boleh 0." },
        { status: 400 }
      );
    }

    const existing = await prisma.savingsGoal.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Target tabungan tidak ditemukan." },
        { status: 404 }
      );
    }

    const current = Number(existing.currentAmount);
    const nextAmount = current + delta;

    if (nextAmount < 0) {
      return NextResponse.json(
        { error: "Penarikan melebihi dana yang sudah dialokasikan di target ini." },
        { status: 400 }
      );
    }

    const updated = await prisma.savingsGoal.update({
      where: { id },
      data: {
        currentAmount: new Prisma.Decimal(nextAmount.toFixed(2)),
      },
      include: GOAL_INCLUDE,
    });

    return NextResponse.json({
      goal: serializeGoal(updated),
      message:
        delta > 0
          ? `Alokasi dana ke "${updated.name}" berhasil ditambahkan.`
          : `Dana dari "${updated.name}" berhasil dilepaskan kembali ke saldo bebas pakai.`,
    });
  } catch (error) {
    console.error("POST /api/goals/[id]/contribute error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui alokasi dana target tabungan." },
      { status: 500 }
    );
  }
}
