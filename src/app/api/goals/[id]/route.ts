import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseWibDateInput } from "@/lib/date";
import { GOAL_INCLUDE, serializeGoal } from "@/lib/serializers";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = await prisma.savingsGoal.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Target tabungan tidak ditemukan." },
        { status: 404 }
      );
    }

    const body = await request.json();
    const updateData: {
      name?: string;
      targetAmount?: Prisma.Decimal;
      currentAmount?: Prisma.Decimal;
      walletId?: string | null;
      deadline?: Date | null;
      color?: string;
      icon?: string;
    } = {};

    if (typeof body?.name === "string") {
      const trimmed = body.name.trim();
      if (!trimmed) {
        return NextResponse.json(
          { error: "Nama target tidak boleh kosong." },
          { status: 400 }
        );
      }
      updateData.name = trimmed;
    }

    if (body?.targetAmount !== undefined) {
      const amt = Number(body.targetAmount);
      if (!Number.isFinite(amt) || amt <= 0) {
        return NextResponse.json(
          { error: "Target dana harus lebih besar dari 0." },
          { status: 400 }
        );
      }
      updateData.targetAmount = new Prisma.Decimal(amt.toFixed(2));
    }

    if (body?.currentAmount !== undefined) {
      const amt = Number(body.currentAmount);
      if (!Number.isFinite(amt) || amt < 0) {
        return NextResponse.json(
          { error: "Dana terkumpul tidak boleh bernilai negatif." },
          { status: 400 }
        );
      }
      updateData.currentAmount = new Prisma.Decimal(amt.toFixed(2));
    }

    if (body?.walletId !== undefined) {
      updateData.walletId =
        typeof body.walletId === "string" && body.walletId.trim()
          ? body.walletId.trim()
          : null;
    }

    if (body?.deadline !== undefined) {
      updateData.deadline =
        typeof body.deadline === "string" && body.deadline.trim()
          ? parseWibDateInput(body.deadline.trim(), "12:00")
          : null;
    }

    if (
      typeof body?.color === "string" &&
      /^#[0-9a-fA-F]{6}$/.test(body.color.trim())
    ) {
      updateData.color = body.color.trim();
    }

    if (typeof body?.icon === "string" && body.icon.trim()) {
      updateData.icon = body.icon.trim();
    }

    const updated = await prisma.savingsGoal.update({
      where: { id },
      data: updateData,
      include: GOAL_INCLUDE,
    });

    return NextResponse.json({ goal: serializeGoal(updated) });
  } catch (error) {
    console.error("PATCH /api/goals/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui target tabungan." },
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
    const existing = await prisma.savingsGoal.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Target tabungan tidak ditemukan." },
        { status: 404 }
      );
    }

    await prisma.savingsGoal.delete({ where: { id } });

    return NextResponse.json({
      deleted: true,
      message: "Target tabungan berhasil dihapus.",
    });
  } catch (error) {
    console.error("DELETE /api/goals/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus target tabungan." },
      { status: 500 }
    );
  }
}
