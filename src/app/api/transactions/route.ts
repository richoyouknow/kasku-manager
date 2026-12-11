import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseWibDateInput } from "@/lib/date";
import { applyTransactionBalance } from "@/lib/transaction-balance";
import {
  buildTransactionWhere,
  serializeTransaction,
  TRANSACTION_INCLUDE,
} from "@/lib/transaction-query";
import { SplitItemDTO, TransactionSource, TransactionType } from "@/lib/types";

const VALID_TYPES: TransactionType[] = ["income", "expense", "transfer"];
const VALID_SOURCES: TransactionSource[] = [
  "manual",
  "receipt_scan",
  "notification",
  "recurring",
];

function validateAndNormalizeSplitItems(
  rawItems: unknown,
  totalAmount: number
): { itemsJson: string | null; error?: string } {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { itemsJson: null };
  }

  const normalized: SplitItemDTO[] = [];
  let sum = 0;

  for (const raw of rawItems) {
    const name = typeof raw?.name === "string" ? raw.name.trim() : "";
    const amount = Number(raw?.amount ?? 0);
    const categoryId =
      typeof raw?.categoryId === "string" && raw.categoryId.trim()
        ? raw.categoryId.trim()
        : null;
    const categoryName =
      typeof raw?.categoryName === "string" && raw.categoryName.trim()
        ? raw.categoryName.trim()
        : null;

    if (!name) {
      return { itemsJson: null, error: "Setiap item rincian wajib memiliki nama." };
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        itemsJson: null,
        error: `Nominal item "${name}" harus lebih besar dari 0.`,
      };
    }

    sum += amount;
    normalized.push({ name, amount, categoryId, categoryName });
  }

  if (Math.abs(sum - totalAmount) > 0.01) {
    return {
      itemsJson: null,
      error: `Total rincian item (Rp${Math.round(sum).toLocaleString("id-ID")}) harus sama dengan nominal transaksi (Rp${Math.round(totalAmount).toLocaleString("id-ID")}).`,
    };
  }

  return { itemsJson: JSON.stringify(normalized) };
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const where = buildTransactionWhere(searchParams);

    const limitParam = Number(searchParams.get("limit") ?? 100);
    const limit = Number.isFinite(limitParam)
      ? Math.min(Math.max(limitParam, 1), 500)
      : 100;

    const [rows, totals] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
        take: limit,
        include: TRANSACTION_INCLUDE,
      }),
      prisma.transaction.findMany({
        where,
        select: {
          type: true,
          amount: true,
          adminFee: true,
        },
      }),
    ]);

    let totalIncome = 0;
    let totalExpense = 0;
    let totalTransfer = 0;
    let totalAdminFee = 0;

    for (const row of totals) {
      const amt = Number(row.amount);
      const fee = Number(row.adminFee);
      if (row.type === "income") totalIncome += amt;
      else if (row.type === "expense") totalExpense += amt;
      else if (row.type === "transfer") {
        totalTransfer += amt;
        totalAdminFee += fee;
      }
    }

    return NextResponse.json({
      transactions: rows.map(serializeTransaction),
      totalCount: totals.length,
      summary: {
        totalIncome,
        totalExpense: totalExpense + totalAdminFee,
        totalTransfer,
        totalAdminFee,
      },
    });
  } catch (error) {
    console.error("GET /api/transactions error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil daftar transaksi." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const type = typeof body?.type === "string" ? body.type.trim() : "";
    const walletId =
      typeof body?.walletId === "string" ? body.walletId.trim() : "";
    const targetWalletId =
      typeof body?.targetWalletId === "string" && body.targetWalletId.trim()
        ? body.targetWalletId.trim()
        : null;
    const categoryId =
      typeof body?.categoryId === "string" && body.categoryId.trim()
        ? body.categoryId.trim()
        : null;
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const notes =
      typeof body?.notes === "string" && body.notes.trim()
        ? body.notes.trim()
        : null;
    const rawText =
      typeof body?.rawText === "string" && body.rawText.trim()
        ? body.rawText.trim().slice(0, 10000)
        : null;
    const amount = Number(body?.amount);
    const adminFee = type === "transfer" ? Number(body?.adminFee ?? 0) : 0;
    const source =
      typeof body?.source === "string" &&
      VALID_SOURCES.includes(body.source as TransactionSource)
        ? (body.source as TransactionSource)
        : "manual";

    if (!VALID_TYPES.includes(type as TransactionType)) {
      return NextResponse.json(
        { error: "Jenis transaksi harus income, expense, atau transfer." },
        { status: 400 }
      );
    }

    if (!walletId) {
      return NextResponse.json(
        { error: "Dompet asal wajib dipilih." },
        { status: 400 }
      );
    }

    if (!title) {
      return NextResponse.json(
        { error: "Judul atau keterangan transaksi wajib diisi." },
        { status: 400 }
      );
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { error: "Nominal transaksi harus lebih besar dari 0." },
        { status: 400 }
      );
    }

    if (!Number.isFinite(adminFee) || adminFee < 0) {
      return NextResponse.json(
        { error: "Biaya admin tidak boleh bernilai negatif." },
        { status: 400 }
      );
    }

    if (type === "transfer") {
      if (!targetWalletId) {
        return NextResponse.json(
          { error: "Dompet tujuan wajib dipilih untuk transfer." },
          { status: 400 }
        );
      }
      if (targetWalletId === walletId) {
        return NextResponse.json(
          { error: "Dompet asal dan dompet tujuan tidak boleh sama." },
          { status: 400 }
        );
      }
    }

    const { itemsJson, error: splitError } = validateAndNormalizeSplitItems(
      type === "transfer" ? [] : body?.items,
      amount
    );
    if (splitError) {
      return NextResponse.json({ error: splitError }, { status: 400 });
    }

    let transactionDate = new Date();
    if (typeof body?.date === "string" && body.date.trim()) {
      transactionDate = parseWibDateInput(
        body.date,
        typeof body?.time === "string" ? body.time : undefined
      );
    } else if (
      typeof body?.transactionDate === "string" &&
      body.transactionDate.trim()
    ) {
      const parsed = new Date(body.transactionDate);
      if (!Number.isNaN(parsed.getTime())) {
        transactionDate = parsed;
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      const sourceWallet = await tx.wallet.findUnique({
        where: { id: walletId },
      });
      if (!sourceWallet) {
        throw new Error("WALLET_NOT_FOUND");
      }

      if (type === "transfer" && targetWalletId) {
        const destWallet = await tx.wallet.findUnique({
          where: { id: targetWalletId },
        });
        if (!destWallet) {
          throw new Error("TARGET_WALLET_NOT_FOUND");
        }
      }

      const amountDecimal = new Prisma.Decimal(amount.toFixed(2));
      const adminFeeDecimal = new Prisma.Decimal(adminFee.toFixed(2));

      const record = await tx.transaction.create({
        data: {
          walletId,
          targetWalletId: type === "transfer" ? targetWalletId : null,
          categoryId: type === "transfer" ? null : categoryId,
          type,
          amount: amountDecimal,
          adminFee: adminFeeDecimal,
          title,
          notes,
          itemsJson,
          rawText,
          source,
          status: "confirmed",
          transactionDate,
        },
        include: TRANSACTION_INCLUDE,
      });

      await applyTransactionBalance(tx, {
        type,
        walletId,
        targetWalletId: type === "transfer" ? targetWalletId : null,
        amount: amountDecimal,
        adminFee: adminFeeDecimal,
      });

      return record;
    });

    return NextResponse.json(
      { transaction: serializeTransaction(created) },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "WALLET_NOT_FOUND") {
        return NextResponse.json(
          { error: "Dompet asal tidak ditemukan." },
          { status: 404 }
        );
      }
      if (error.message === "TARGET_WALLET_NOT_FOUND") {
        return NextResponse.json(
          { error: "Dompet tujuan tidak ditemukan." },
          { status: 404 }
        );
      }
    }
    console.error("POST /api/transactions error:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan transaksi." },
      { status: 500 }
    );
  }
}
