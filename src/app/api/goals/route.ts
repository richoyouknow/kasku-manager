import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseWibDateInput } from "@/lib/date";
import { GOAL_INCLUDE, serializeGoal } from "@/lib/serializers";

export async function GET() {
  try {
    const rows = await prisma.savingsGoal.findMany({
      orderBy: [{ createdAt: "desc" }],
      include: GOAL_INCLUDE,
    });

    const goals = rows.map(serializeGoal);
    const totalTarget = goals.reduce((s, g) => s + g.targetAmount, 0);
    const totalAllocated = goals.reduce((s, g) => s + g.currentAmount, 0);

    return NextResponse.json({
      goals,
      summary: {
        totalTarget,
        totalAllocated,
        totalRemaining: Math.max(0, totalTarget - totalAllocated),
      },
    });
  } catch (error) {
    console.error("GET /api/goals error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil daftar target tabungan." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const targetAmount = Number(body?.targetAmount);
    const currentAmount = Number(body?.currentAmount ?? 0);
    const walletId =
      typeof body?.walletId === "string" && body.walletId.trim()
        ? body.walletId.trim()
        : null;
    const deadlineStr =
      typeof body?.deadline === "string" && body.deadline.trim()
        ? body.deadline.trim()
        : null;
    const color =
      typeof body?.color === "string" && /^#[0-9a-fA-F]{6}$/.test(body.color.trim())
        ? body.color.trim()
        : "#0F5C44";
    const icon =
      typeof body?.icon === "string" && body.icon.trim()
        ? body.icon.trim()
        : "shield";

    if (!name) {
      return NextResponse.json(
        { error: "Nama target tabungan wajib diisi." },
        { status: 400 }
      );
    }

    if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
      return NextResponse.json(
        { error: "Target dana harus lebih besar dari 0." },
        { status: 400 }
      );
    }

    if (!Number.isFinite(currentAmount) || currentAmount < 0) {
      return NextResponse.json(
        { error: "Saldo terkumpul awal tidak boleh bernilai negatif." },
        { status: 400 }
      );
    }

    if (walletId) {
      const wallet = await prisma.wallet.findUnique({ where: { id: walletId } });
      if (!wallet) {
        return NextResponse.json(
          { error: "Dompet yang ditautkan tidak ditemukan." },
          { status: 404 }
        );
      }
    }

    const deadline = deadlineStr ? parseWibDateInput(deadlineStr, "12:00") : null;

    const created = await prisma.savingsGoal.create({
      data: {
        name,
        targetAmount: new Prisma.Decimal(targetAmount.toFixed(2)),
        currentAmount: new Prisma.Decimal(currentAmount.toFixed(2)),
        walletId,
        deadline,
        icon,
        color,
      },
      include: GOAL_INCLUDE,
    });

    return NextResponse.json(
      { goal: serializeGoal(created) },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/goals error:", error);
    return NextResponse.json(
      { error: "Gagal membuat target tabungan." },
      { status: 500 }
    );
  }
}
