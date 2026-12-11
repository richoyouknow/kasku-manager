import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { reverseTransactionBalance } from "@/lib/transaction-balance";
import {
  computeDebtStatus,
  DEBT_INCLUDE,
  serializeDebt,
} from "@/lib/serializers";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; paymentId: string }> }
) {
  try {
    const { id, paymentId } = await context.params;

    const updatedDebt = await prisma.$transaction(async (tx) => {
      const payment = await tx.debtPayment.findFirst({
        where: { id: paymentId, debtId: id },
        include: { debt: true },
      });

      if (!payment) {
        throw new Error("PAYMENT_NOT_FOUND");
      }

      const linkedTxId = payment.transactionId;
      await tx.debtPayment.delete({ where: { id: paymentId } });

      if (linkedTxId) {
        const linkedTx = await tx.transaction.findUnique({
          where: { id: linkedTxId },
        });
        if (linkedTx) {
          await tx.transaction.delete({ where: { id: linkedTx.id } });
          await reverseTransactionBalance(tx, {
            type: linkedTx.type,
            walletId: linkedTx.walletId,
            targetWalletId: linkedTx.targetWalletId,
            amount: linkedTx.amount,
            adminFee: linkedTx.adminFee,
          });
        }
      }

      const nextPaid = Math.max(
        0,
        Number(payment.debt.paidAmount) - Number(payment.amount)
      );
      const nextStatus = computeDebtStatus(
        nextPaid,
        Number(payment.debt.totalAmount)
      );

      return tx.debtRecord.update({
        where: { id },
        data: {
          paidAmount: new Prisma.Decimal(nextPaid.toFixed(2)),
          status: nextStatus,
        },
        include: DEBT_INCLUDE,
      });
    });

    return NextResponse.json({
      debt: serializeDebt(updatedDebt),
      message: "Riwayat pembayaran dihapus dan saldo terkait telah disesuaikan.",
    });
  } catch (error) {
    if (error instanceof Error && error.message === "PAYMENT_NOT_FOUND") {
      return NextResponse.json(
        { error: "Riwayat pembayaran tidak ditemukan." },
        { status: 404 }
      );
    }
    console.error("DELETE /api/debts/[id]/payments/[paymentId] error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus riwayat pembayaran." },
      { status: 500 }
    );
  }
}
