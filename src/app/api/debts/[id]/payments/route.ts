import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseWibDateInput } from "@/lib/date";
import { applyTransactionBalance } from "@/lib/transaction-balance";
import {
  computeDebtStatus,
  DEBT_INCLUDE,
  serializeDebt,
} from "@/lib/serializers";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();

    const amount = Number(body?.amount);
    const walletId =
      typeof body?.walletId === "string" && body.walletId.trim()
        ? body.walletId.trim()
        : null;
    const notes =
      typeof body?.notes === "string" && body.notes.trim()
        ? body.notes.trim()
        : null;
    const dateStr =
      typeof body?.date === "string" && body.date.trim()
        ? body.date.trim()
        : null;

    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { error: "Nominal cicilan/pelunasan harus lebih besar dari 0." },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const debt = await tx.debtRecord.findUnique({ where: { id } });
      if (!debt) {
        throw new Error("DEBT_NOT_FOUND");
      }

      const total = Number(debt.totalAmount);
      const alreadyPaid = Number(debt.paidAmount);
      const remaining = Math.max(0, total - alreadyPaid);

      if (remaining <= 0.001) {
        throw new Error("ALREADY_PAID");
      }

      if (amount - remaining > 0.01) {
        throw new Error(`OVERPAY:${remaining}`);
      }

      const paymentDate = dateStr ? parseWibDateInput(dateStr) : new Date();
      const amountDecimal = new Prisma.Decimal(amount.toFixed(2));
      let createdTransactionId: string | null = null;

      if (walletId) {
        const wallet = await tx.wallet.findUnique({ where: { id: walletId } });
        if (!wallet) {
          throw new Error("WALLET_NOT_FOUND");
        }

        const txType = debt.type === "payable" ? "expense" : "income";
        const catName =
          debt.type === "payable" ? "Pembayaran Hutang" : "Penerimaan Piutang";

        let category = await tx.category.findFirst({
          where: { name: catName, type: txType },
        });
        if (!category) {
          category = await tx.category.create({
            data: {
              name: catName,
              type: txType,
              icon: "hand-heart",
              color: txType === "expense" ? "#9A6312" : "#0F5C44",
            },
          });
        }

        const isFull = amount + 0.01 >= remaining;
        const titlePrefix =
          debt.type === "payable"
            ? isFull
              ? "Pelunasan Hutang ke"
              : "Cicilan Hutang ke"
            : isFull
            ? "Pelunasan Piutang dari"
            : "Cicilan Piutang dari";

        const createdTx = await tx.transaction.create({
          data: {
            walletId: wallet.id,
            categoryId: category.id,
            type: txType,
            amount: amountDecimal,
            adminFee: new Prisma.Decimal(0),
            title: `${titlePrefix} ${debt.personName}`,
            notes,
            source: "manual",
            status: "confirmed",
            transactionDate: paymentDate,
          },
          select: { id: true },
        });

        await applyTransactionBalance(tx, {
          type: txType,
          walletId: wallet.id,
          targetWalletId: null,
          amount: amountDecimal,
          adminFee: new Prisma.Decimal(0),
        });

        createdTransactionId = createdTx.id;
      }

      await tx.debtPayment.create({
        data: {
          debtId: debt.id,
          transactionId: createdTransactionId,
          amount: amountDecimal,
          paymentDate,
          notes,
        },
      });

      const nextPaid = alreadyPaid + amount;
      const nextStatus = computeDebtStatus(nextPaid, total);

      const updatedDebt = await tx.debtRecord.update({
        where: { id: debt.id },
        data: {
          paidAmount: new Prisma.Decimal(nextPaid.toFixed(2)),
          status: nextStatus,
        },
        include: DEBT_INCLUDE,
      });

      return updatedDebt;
    });

    return NextResponse.json(
      {
        debt: serializeDebt(result),
        message: walletId
          ? "Pembayaran berhasil dicatat dan saldo dompet telah diperbarui."
          : "Pembayaran berhasil dicatat tanpa mutasi dompet.",
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "DEBT_NOT_FOUND") {
        return NextResponse.json(
          { error: "Catatan hutang/piutang tidak ditemukan." },
          { status: 404 }
        );
      }
      if (error.message === "ALREADY_PAID") {
        return NextResponse.json(
          { error: "Catatan ini sudah berstatus lunas." },
          { status: 400 }
        );
      }
      if (error.message === "WALLET_NOT_FOUND") {
        return NextResponse.json(
          { error: "Dompet yang dipilih tidak ditemukan." },
          { status: 404 }
        );
      }
      if (error.message.startsWith("OVERPAY:")) {
        const rem = Number(error.message.split(":")[1] || 0);
        return NextResponse.json(
          {
            error: `Nominal pembayaran melebihi sisa tagihan (Rp${Math.round(rem).toLocaleString("id-ID")}).`,
          },
          { status: 400 }
        );
      }
    }
    console.error("POST /api/debts/[id]/payments error:", error);
    return NextResponse.json(
      { error: "Gagal mencatat pembayaran cicilan." },
      { status: 500 }
    );
  }
}
