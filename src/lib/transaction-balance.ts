import { Prisma } from "@prisma/client";

export interface BalanceEffectInput {
  type: string;
  walletId: string;
  targetWalletId?: string | null;
  amount: Prisma.Decimal | number;
  adminFee: Prisma.Decimal | number;
}

function toDecimal(val: Prisma.Decimal | number): Prisma.Decimal {
  return val instanceof Prisma.Decimal ? val : new Prisma.Decimal(val);
}

/**
 * Menerapkan mutasi saldo dompet untuk satu transaksi di dalam prisma.$transaction.
 */
export async function applyTransactionBalance(
  tx: Prisma.TransactionClient,
  input: BalanceEffectInput
): Promise<void> {
  const amount = toDecimal(input.amount);
  const adminFee = toDecimal(input.adminFee);

  if (input.type === "income") {
    await tx.wallet.update({
      where: { id: input.walletId },
      data: { balance: { increment: amount } },
    });
    return;
  }

  if (input.type === "expense") {
    await tx.wallet.update({
      where: { id: input.walletId },
      data: { balance: { decrement: amount } },
    });
    return;
  }

  if (input.type === "transfer") {
    const totalOut = amount.plus(adminFee);
    await tx.wallet.update({
      where: { id: input.walletId },
      data: { balance: { decrement: totalOut } },
    });
    if (input.targetWalletId) {
      await tx.wallet.update({
        where: { id: input.targetWalletId },
        data: { balance: { increment: amount } },
      });
    }
  }
}

/**
 * Membalikkan efek saldo dompet dari transaksi sebelumnya (untuk Edit/Hapus atomik).
 */
export async function reverseTransactionBalance(
  tx: Prisma.TransactionClient,
  input: BalanceEffectInput
): Promise<void> {
  const amount = toDecimal(input.amount);
  const adminFee = toDecimal(input.adminFee);

  if (input.type === "income") {
    await tx.wallet.update({
      where: { id: input.walletId },
      data: { balance: { decrement: amount } },
    });
    return;
  }

  if (input.type === "expense") {
    await tx.wallet.update({
      where: { id: input.walletId },
      data: { balance: { increment: amount } },
    });
    return;
  }

  if (input.type === "transfer") {
    const totalOut = amount.plus(adminFee);
    await tx.wallet.update({
      where: { id: input.walletId },
      data: { balance: { increment: totalOut } },
    });
    if (input.targetWalletId) {
      await tx.wallet.update({
        where: { id: input.targetWalletId },
        data: { balance: { decrement: amount } },
      });
    }
  }
}
