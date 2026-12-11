import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseWibDateInput } from "@/lib/date";
import {
  computeDebtStatus,
  DEBT_INCLUDE,
  serializeDebt,
} from "@/lib/serializers";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = await prisma.debtRecord.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Catatan hutang/piutang tidak ditemukan." },
        { status: 404 }
      );
    }

    const body = await request.json();
    const updateData: {
      personName?: string;
      totalAmount?: Prisma.Decimal;
      dueDate?: Date | null;
      notes?: string | null;
      status?: string;
    } = {};

    if (typeof body?.personName === "string") {
      const trimmed = body.personName.trim();
      if (!trimmed) {
        return NextResponse.json(
          { error: "Nama pihak tidak boleh kosong." },
          { status: 400 }
        );
      }
      updateData.personName = trimmed;
    }

    if (body?.totalAmount !== undefined) {
      const nextTotal = Number(body.totalAmount);
      if (!Number.isFinite(nextTotal) || nextTotal <= 0) {
        return NextResponse.json(
          { error: "Total nominal harus lebih besar dari 0." },
          { status: 400 }
        );
      }
      const paid = Number(existing.paidAmount);
      if (nextTotal + 0.001 < paid) {
        return NextResponse.json(
          {
            error: `Total nominal tidak boleh lebih kecil dari jumlah yang sudah dibayar (Rp${Math.round(paid).toLocaleString("id-ID")}).`,
          },
          { status: 400 }
        );
      }
      updateData.totalAmount = new Prisma.Decimal(nextTotal.toFixed(2));
      updateData.status = computeDebtStatus(paid, nextTotal);
    }

    if (body?.dueDate !== undefined) {
      if (typeof body.dueDate === "string" && body.dueDate.trim()) {
        updateData.dueDate = parseWibDateInput(body.dueDate.trim(), "12:00");
      } else {
        updateData.dueDate = null;
      }
    }

    if (body?.notes !== undefined) {
      updateData.notes =
        typeof body.notes === "string" && body.notes.trim()
          ? body.notes.trim()
          : null;
    }

    const updated = await prisma.debtRecord.update({
      where: { id },
      data: updateData,
      include: DEBT_INCLUDE,
    });

    return NextResponse.json({ debt: serializeDebt(updated) });
  } catch (error) {
    console.error("PATCH /api/debts/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui catatan hutang/piutang." },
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
    const existing = await prisma.debtRecord.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Catatan hutang/piutang tidak ditemukan." },
        { status: 404 }
      );
    }

    await prisma.debtRecord.delete({ where: { id } });

    return NextResponse.json({
      deleted: true,
      message: "Catatan hutang/piutang berhasil dihapus.",
    });
  } catch (error) {
    console.error("DELETE /api/debts/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus catatan hutang/piutang." },
      { status: 500 }
    );
  }
}
