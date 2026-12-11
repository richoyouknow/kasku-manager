import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseWibDateInput } from "@/lib/date";
import { serializeTransaction, TRANSACTION_INCLUDE } from "@/lib/transaction-query";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();

    const actualBalance = Number(body?.actualBalance);
    const notes =
      typeof body?.notes === "string" && body.notes.trim()
        ? body.notes.trim()
        : null;
    const dateStr =
      typeof body?.date === "string" && body.date.trim()
        ? body.date.trim()
        : undefined;

    if (!Number.isFinite(actualBalance)) {
      return NextResponse.json(
        { error: "Nominal saldo sebenarnya tidak valid." },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const wallet = await tx.wallet.findUnique({ where: { id } });
      if (!wallet) {
        return { notFound: true as const };
      }

      const currentBalance = new Prisma.Decimal(wallet.balance);
      const targetBalance = new Prisma.Decimal(actualBalance.toFixed(2));
      const diff = targetBalance.minus(currentBalance);

      if (diff.abs().lessThan(new Prisma.Decimal("0.01"))) {
        return {
          unchanged: true as const,
          wallet,
        };
      }

      const txType = diff.greaterThan(0) ? "income" : "expense";
      const adjustmentAmount = diff.abs();

      let category = await tx.category.findFirst({
        where: {
          name: "Penyesuaian Saldo",
          type: txType,
        },
      });

      if (!category) {
        category = await tx.category.create({
          data: {
            name: "Penyesuaian Saldo",
            type: txType,
            icon: "scale",
            color: "#4E5A56",
          },
        });
      }

      const txDate = dateStr ? parseWibDateInput(dateStr) : new Date();

      const transaction = await tx.transaction.create({
        data: {
          walletId: wallet.id,
          categoryId: category.id,
          type: txType,
          amount: adjustmentAmount,
          adminFee: new Prisma.Decimal(0),
          title: `Penyesuaian Saldo ${wallet.name}`,
          notes:
            notes ??
            `Penyesuaian dari saldo tercatat Rp${Number(currentBalance).toLocaleString("id-ID")} ke Rp${Number(targetBalance).toLocaleString("id-ID")}.`,
          source: "manual",
          status: "confirmed",
          transactionDate: txDate,
        },
        include: TRANSACTION_INCLUDE,
      });

      const updatedWallet = await tx.wallet.update({
        where: { id: wallet.id },
        data: { balance: targetBalance },
      });

      return {
        unchanged: false as const,
        wallet: updatedWallet,
        transaction,
      };
    });

    if ("notFound" in result) {
      return NextResponse.json(
        { error: "Dompet tidak ditemukan." },
        { status: 404 }
      );
    }

    if (result.unchanged) {
      return NextResponse.json({
        unchanged: true,
        message: "Saldo dompet sudah sesuai, tidak ada selisih yang dicatat.",
      });
    }

    return NextResponse.json({
      unchanged: false,
      balance: Number(result.wallet.balance),
      transaction: serializeTransaction(result.transaction),
      message: "Saldo dompet berhasil disesuaikan dan transaksi selisih telah dicatat.",
    });
  } catch (error) {
    console.error("POST /api/wallets/[id]/reconcile error:", error);
    return NextResponse.json(
      { error: "Gagal melakukan penyesuaian saldo." },
      { status: 500 }
    );
  }
}
