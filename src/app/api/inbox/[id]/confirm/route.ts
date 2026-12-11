import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  applyTransactionBalance,
  reverseTransactionBalance,
} from "@/lib/transaction-balance";
import {
  serializeTransaction,
  TRANSACTION_INCLUDE,
} from "@/lib/transaction-query";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    let body: Record<string, unknown> = {};
    try {
      body = await request.json();
    } catch {
      // Body kosong berarti konfirmasi dengan data yang sudah ada
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.transaction.findUnique({ where: { id } });
      if (!existing) {
        throw new Error("NOT_FOUND");
      }

      const nextCategoryId =
        body.categoryId !== undefined
          ? typeof body.categoryId === "string" && body.categoryId.trim()
            ? body.categoryId.trim()
            : null
          : existing.categoryId;

      const nextTitle =
        typeof body.title === "string" && body.title.trim()
          ? body.title.trim()
          : existing.title;

      const nextWalletId =
        typeof body.walletId === "string" && body.walletId.trim()
          ? body.walletId.trim()
          : existing.walletId;

      const nextType =
        body.type === "income" || body.type === "expense"
          ? body.type
          : existing.type;

      const nextAmount =
        body.amount !== undefined && Number.isFinite(Number(body.amount)) && Number(body.amount) > 0
          ? new Prisma.Decimal(Number(body.amount).toFixed(2))
          : existing.amount;

      const balanceChanged =
        nextWalletId !== existing.walletId ||
        nextType !== existing.type ||
        !nextAmount.equals(existing.amount);

      if (balanceChanged) {
        await reverseTransactionBalance(tx, {
          type: existing.type,
          walletId: existing.walletId,
          targetWalletId: existing.targetWalletId,
          amount: existing.amount,
          adminFee: existing.adminFee,
        });
      }

      const saved = await tx.transaction.update({
        where: { id },
        data: {
          categoryId: nextCategoryId,
          title: nextTitle,
          walletId: nextWalletId,
          type: nextType,
          amount: nextAmount,
          status: "confirmed",
        },
        include: TRANSACTION_INCLUDE,
      });

      if (balanceChanged) {
        await applyTransactionBalance(tx, {
          type: nextType,
          walletId: nextWalletId,
          targetWalletId: null,
          amount: nextAmount,
          adminFee: existing.adminFee,
        });
      }

      return saved;
    });

    return NextResponse.json({
      transaction: serializeTransaction(updated),
      message: "Transaksi berhasil dikonfirmasi dan masuk ke riwayat utama.",
    });
  } catch (error) {
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return NextResponse.json(
        { error: "Transaksi tidak ditemukan di inbox." },
        { status: 404 }
      );
    }
    console.error("POST /api/inbox/[id]/confirm error:", error);
    return NextResponse.json(
      { error: "Gagal mengonfirmasi transaksi." },
      { status: 500 }
    );
  }
}
