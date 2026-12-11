import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseWibDateInput } from "@/lib/date";
import { DEBT_INCLUDE, serializeDebt } from "@/lib/serializers";
import { DebtStatus } from "@/lib/types";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const typeParam = searchParams.get("type");
    const statusParam = searchParams.get("status");

    const allRows = await prisma.debtRecord.findMany({
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      include: DEBT_INCLUDE,
    });

    const allDebts = allRows.map(serializeDebt);

    let totalPayableRemaining = 0;
    let totalReceivableRemaining = 0;
    let openPayableCount = 0;
    let openReceivableCount = 0;

    for (const d of allDebts) {
      if (d.status !== "paid") {
        if (d.type === "payable") {
          totalPayableRemaining += d.remainingAmount;
          openPayableCount += 1;
        } else {
          totalReceivableRemaining += d.remainingAmount;
          openReceivableCount += 1;
        }
      }
    }

    const filtered = allDebts.filter((d) => {
      if (typeParam && (typeParam === "payable" || typeParam === "receivable")) {
        if (d.type !== typeParam) return false;
      }
      if (
        statusParam &&
        ["unpaid", "partial", "paid"].includes(statusParam)
      ) {
        if (d.status !== statusParam) return false;
      }
      return true;
    });

    // Urutkan yang belum lunas di atas, lunas di bawah
    const orderRank: Record<DebtStatus, number> = {
      unpaid: 0,
      partial: 1,
      paid: 2,
    };
    filtered.sort(
      (a, b) =>
        orderRank[a.status] - orderRank[b.status] ||
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    return NextResponse.json({
      debts: filtered,
      summary: {
        totalPayableRemaining,
        totalReceivableRemaining,
        openPayableCount,
        openReceivableCount,
      },
    });
  } catch (error) {
    console.error("GET /api/debts error:", error);
    return NextResponse.json(
      { error: "Gagal memuat daftar hutang dan piutang." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const personName =
      typeof body?.personName === "string" ? body.personName.trim() : "";
    const type = typeof body?.type === "string" ? body.type.trim() : "";
    const totalAmount = Number(body?.totalAmount);
    const notes =
      typeof body?.notes === "string" && body.notes.trim()
        ? body.notes.trim()
        : null;
    const dueDateStr =
      typeof body?.dueDate === "string" && body.dueDate.trim()
        ? body.dueDate.trim()
        : null;

    if (!personName) {
      return NextResponse.json(
        { error: "Nama pihak/orang wajib diisi." },
        { status: 400 }
      );
    }

    if (type !== "payable" && type !== "receivable") {
      return NextResponse.json(
        { error: "Jenis catatan harus payable (hutang) atau receivable (piutang)." },
        { status: 400 }
      );
    }

    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      return NextResponse.json(
        { error: "Total nominal harus lebih besar dari 0." },
        { status: 400 }
      );
    }

    const dueDate = dueDateStr ? parseWibDateInput(dueDateStr, "12:00") : null;

    const created = await prisma.debtRecord.create({
      data: {
        personName,
        type,
        totalAmount: new Prisma.Decimal(totalAmount.toFixed(2)),
        paidAmount: new Prisma.Decimal(0),
        dueDate,
        notes,
        status: "unpaid",
      },
      include: DEBT_INCLUDE,
    });

    return NextResponse.json(
      { debt: serializeDebt(created) },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/debts error:", error);
    return NextResponse.json(
      { error: "Gagal menambahkan catatan hutang/piutang." },
      { status: 500 }
    );
  }
}
