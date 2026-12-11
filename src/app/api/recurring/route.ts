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

export async function GET() {
  try {
    const rows = await prisma.recurringTransaction.findMany({
      orderBy: [{ isActive: "desc" }, { nextRunDate: "asc" }],
      include: RECURRING_INCLUDE,
    });

    const items = rows.map(serializeRecurring);
    const dueCount = items.filter((r) => r.isDueToday).length;

    return NextResponse.json({
      recurring: items,
      dueCount,
    });
  } catch (error) {
    console.error("GET /api/recurring error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil daftar transaksi berulang." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const type = typeof body?.type === "string" ? body.type.trim() : "";
    const walletId =
      typeof body?.walletId === "string" ? body.walletId.trim() : "";
    const categoryId =
      typeof body?.categoryId === "string" && body.categoryId.trim()
        ? body.categoryId.trim()
        : null;
    const frequency =
      typeof body?.frequency === "string" ? body.frequency.trim() : "";
    const amount = Number(body?.amount);
    const nextRunDateStr =
      typeof body?.nextRunDate === "string" ? body.nextRunDate.trim() : "";
    const isActive =
      typeof body?.isActive === "boolean" ? body.isActive : true;

    if (!title) {
      return NextResponse.json(
        { error: "Judul jadwal rutin wajib diisi." },
        { status: 400 }
      );
    }

    if (type !== "income" && type !== "expense") {
      return NextResponse.json(
        { error: "Jenis transaksi berulang harus income atau expense." },
        { status: 400 }
      );
    }

    if (!walletId) {
      return NextResponse.json(
        { error: "Dompet wajib dipilih." },
        { status: 400 }
      );
    }

    if (!VALID_FREQUENCIES.includes(frequency as RecurringFrequency)) {
      return NextResponse.json(
        { error: "Frekuensi harus daily, weekly, monthly, atau yearly." },
        { status: 400 }
      );
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { error: "Nominal harus lebih besar dari 0." },
        { status: 400 }
      );
    }

    if (!nextRunDateStr) {
      return NextResponse.json(
        { error: "Tanggal eksekusi berikutnya wajib diisi." },
        { status: 400 }
      );
    }

    const wallet = await prisma.wallet.findUnique({ where: { id: walletId } });
    if (!wallet) {
      return NextResponse.json(
        { error: "Dompet tidak ditemukan." },
        { status: 404 }
      );
    }

    const nextRunDate = parseWibDateInput(nextRunDateStr, "08:00");

    const created = await prisma.recurringTransaction.create({
      data: {
        title,
        type,
        walletId,
        categoryId,
        frequency,
        amount: new Prisma.Decimal(amount.toFixed(2)),
        nextRunDate,
        isActive,
      },
      include: RECURRING_INCLUDE,
    });

    return NextResponse.json(
      { recurring: serializeRecurring(created) },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/recurring error:", error);
    return NextResponse.json(
      { error: "Gagal menambahkan jadwal transaksi berulang." },
      { status: 500 }
    );
  }
}
