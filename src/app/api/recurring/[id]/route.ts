import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseWibDateInput } from "@/lib/date";
import { RECURRING_INCLUDE, serializeRecurring } from "@/lib/serializers";
import { RecurringFrequency } from "@/lib/types";

const VALID_FREQUENCIES: RecurringFrequency[] = [
  "daily",
  "weekly",
  "monthly",
  "yearly",
];

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = await prisma.recurringTransaction.findUnique({
      where: { id },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Jadwal berulang tidak ditemukan." },
        { status: 404 }
      );
    }

    const body = await request.json();
    const updateData: {
      title?: string;
      type?: string;
      walletId?: string;
      categoryId?: string | null;
      amount?: Prisma.Decimal;
      frequency?: string;
      nextRunDate?: Date;
      isActive?: boolean;
    } = {};

    if (typeof body?.title === "string") {
      const trimmed = body.title.trim();
      if (!trimmed) {
        return NextResponse.json(
          { error: "Judul tidak boleh kosong." },
          { status: 400 }
        );
      }
      updateData.title = trimmed;
    }

    if (typeof body?.type === "string") {
      if (body.type !== "income" && body.type !== "expense") {
        return NextResponse.json(
          { error: "Jenis tidak valid." },
          { status: 400 }
        );
      }
      updateData.type = body.type;
    }

    if (typeof body?.walletId === "string" && body.walletId.trim()) {
      updateData.walletId = body.walletId.trim();
    }

    if (body?.categoryId !== undefined) {
      updateData.categoryId =
        typeof body.categoryId === "string" && body.categoryId.trim()
          ? body.categoryId.trim()
          : null;
    }

    if (body?.amount !== undefined) {
      const amt = Number(body.amount);
      if (!Number.isFinite(amt) || amt <= 0) {
        return NextResponse.json(
          { error: "Nominal harus lebih besar dari 0." },
          { status: 400 }
        );
      }
      updateData.amount = new Prisma.Decimal(amt.toFixed(2));
    }

    if (typeof body?.frequency === "string") {
      if (!VALID_FREQUENCIES.includes(body.frequency as RecurringFrequency)) {
        return NextResponse.json(
          { error: "Frekuensi tidak valid." },
          { status: 400 }
        );
      }
      updateData.frequency = body.frequency;
    }

    if (typeof body?.nextRunDate === "string" && body.nextRunDate.trim()) {
      updateData.nextRunDate = parseWibDateInput(body.nextRunDate.trim(), "08:00");
    }

    if (typeof body?.isActive === "boolean") {
      updateData.isActive = body.isActive;
    }

    const updated = await prisma.recurringTransaction.update({
      where: { id },
      data: updateData,
      include: RECURRING_INCLUDE,
    });

    return NextResponse.json({ recurring: serializeRecurring(updated) });
  } catch (error) {
    console.error("PATCH /api/recurring/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui jadwal berulang." },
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
    const existing = await prisma.recurringTransaction.findUnique({
      where: { id },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Jadwal berulang tidak ditemukan." },
        { status: 404 }
      );
    }

    await prisma.recurringTransaction.delete({ where: { id } });

    return NextResponse.json({
      deleted: true,
      message: "Jadwal transaksi berulang berhasil dihapus.",
    });
  } catch (error) {
    console.error("DELETE /api/recurring/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus jadwal berulang." },
      { status: 500 }
    );
  }
}
