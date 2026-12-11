import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseWibDateInput } from "@/lib/date";
import {
  applyTransactionBalance,
  reverseTransactionBalance,
} from "@/lib/transaction-balance";
import {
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

function validateSplitItems(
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

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const row = await prisma.transaction.findUnique({
      where: { id },
      include: TRANSACTION_INCLUDE,
    });

    if (!row) {
      return NextResponse.json(
        { error: "Transaksi tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json({ transaction: serializeTransaction(row) });
  } catch (error) {
    console.error("GET /api/transactions/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil detail transaksi." },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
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
    const amount = Number(body?.amount);
    const adminFee = type === "transfer" ? Number(body?.adminFee ?? 0) : 0;
    const source =
      typeof body?.source === "string" &&
      VALID_SOURCES.includes(body.source as TransactionSource)
        ? (body.source as TransactionSource)
        : undefined;

    if (!VALID_TYPES.includes(type as TransactionType)) {
      return NextResponse.json(
        { error: "Jenis transaksi tidak valid." },
        { status: 400 }
      );
    }

    if (!walletId || !title) {
      return NextResponse.json(
        { error: "Dompet dan judul transaksi wajib diisi." },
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

    const { itemsJson, error: splitError } = validateSplitItems(
      type === "transfer" ? [] : body?.items,
      amount
    );
    if (splitError) {
      return NextResponse.json({ error: splitError }, { status: 400 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.transaction.findUnique({ where: { id } });
      if (!existing) {
        throw new Error("NOT_FOUND");
      }

      // 1. Kembalikan saldo dompet dari transaksi sebelumnya
      await reverseTransactionBalance(tx, {
        type: existing.type,
        walletId: existing.walletId,
        targetWalletId: existing.targetWalletId,
        amount: existing.amount,
        adminFee: existing.adminFee,
      });

      // 2. Pastikan dompet baru valid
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

      let transactionDate = existing.transactionDate;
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

      const amountDecimal = new Prisma.Decimal(amount.toFixed(2));
      const adminFeeDecimal = new Prisma.Decimal(adminFee.toFixed(2));

      // 3. Perbarui data transaksi
      const record = await tx.transaction.update({
        where: { id },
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
          ...(source ? { source } : {}),
          transactionDate,
        },
        include: TRANSACTION_INCLUDE,
      });

      // 4. Terapkan mutasi saldo baru secara atomik
      await applyTransactionBalance(tx, {
        type,
        walletId,
        targetWalletId: type === "transfer" ? targetWalletId : null,
        amount: amountDecimal,
        adminFee: adminFeeDecimal,
      });

      return record;
    });

    return NextResponse.json({ transaction: serializeTransaction(updated) });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") {
        return NextResponse.json(
          { error: "Transaksi tidak ditemukan." },
          { status: 404 }
        );
      }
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
    console.error("PUT /api/transactions/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui transaksi." },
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

    await prisma.$transaction(async (tx) => {
      const existing = await tx.transaction.findUnique({ where: { id } });
      if (!existing) {
        throw new Error("NOT_FOUND");
      }

      await tx.transaction.delete({ where: { id } });

      await reverseTransactionBalance(tx, {
        type: existing.type,
        walletId: existing.walletId,
        targetWalletId: existing.targetWalletId,
        amount: existing.amount,
        adminFee: existing.adminFee,
      });
    });

    return NextResponse.json({
      deleted: true,
      message: "Transaksi berhasil dihapus dan saldo dompet telah dikembalikan.",
    });
  } catch (error) {
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return NextResponse.json(
        { error: "Transaksi tidak ditemukan." },
        { status: 404 }
      );
    }
    console.error("DELETE /api/transactions/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus transaksi." },
      { status: 500 }
    );
  }
}
