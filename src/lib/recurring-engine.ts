import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  computeNextRecurringDateWIB,
  formatDateInputWIB,
  getEndOfDayWIB,
} from "@/lib/date";
import { applyTransactionBalance } from "@/lib/transaction-balance";
import { RecurringFrequency } from "@/lib/types";

const MAX_CATCHUP_OCCURRENCES = 12;

export function buildRecurringProcessedKey(
  frequency: string,
  scheduledDate: Date
): string {
  return `${frequency}:${formatDateInputWIB(scheduledDate)}`;
}

/**
 * Mengeksekusi seluruh jadwal transaksi berulang yang jatuh tempo hingga akhir hari WIB saat ini.
 * Menggunakan kunci atomik (lastProcessedKey + nextRunDate) di dalam prisma.$transaction
 * agar tidak terjadi transaksi ganda walaupun dibuka bersamaan di HP dan desktop.
 */
export async function executeDueRecurringTransactions(options?: {
  onlyId?: string;
}): Promise<{ processedCount: number; createdTransactionIds: string[] }> {
  const cutoff = getEndOfDayWIB();

  const dueRules = await prisma.recurringTransaction.findMany({
    where: {
      isActive: true,
      nextRunDate: { lte: cutoff },
      ...(options?.onlyId ? { id: options.onlyId } : {}),
    },
    orderBy: { nextRunDate: "asc" },
  });

  const createdTransactionIds: string[] = [];

  for (const rule of dueRules) {
    let currentNextRun = rule.nextRunDate;
    let iterations = 0;

    while (
      currentNextRun.getTime() <= cutoff.getTime() &&
      iterations < MAX_CATCHUP_OCCURRENCES
    ) {
      iterations += 1;
      const runKey = buildRecurringProcessedKey(rule.frequency, currentNextRun);
      const nextScheduled = computeNextRecurringDateWIB(
        currentNextRun,
        rule.frequency as RecurringFrequency
      );

      const createdId = await prisma.$transaction(async (tx) => {
        // Klaim jadwal secara atomik dengan syarat lastProcessedKey != runKey dan nextRunDate masih cocok
        const claimed = await tx.recurringTransaction.updateMany({
          where: {
            id: rule.id,
            isActive: true,
            nextRunDate: currentNextRun,
            OR: [
              { lastProcessedKey: null },
              { lastProcessedKey: { not: runKey } },
            ],
          },
          data: {
            lastProcessedKey: runKey,
            nextRunDate: nextScheduled,
          },
        });

        if (claimed.count === 0) {
          return null;
        }

        const amountDecimal = new Prisma.Decimal(rule.amount);
        const createdTx = await tx.transaction.create({
          data: {
            walletId: rule.walletId,
            categoryId: rule.categoryId,
            type: rule.type,
            amount: amountDecimal,
            adminFee: new Prisma.Decimal(0),
            title: rule.title,
            notes: `Transaksi berulang otomatis (${runKey})`,
            source: "recurring",
            status: "confirmed",
            transactionDate: currentNextRun,
          },
          select: { id: true },
        });

        await applyTransactionBalance(tx, {
          type: rule.type,
          walletId: rule.walletId,
          targetWalletId: null,
          amount: amountDecimal,
          adminFee: new Prisma.Decimal(0),
        });

        return createdTx.id;
      });

      if (!createdId) {
        // Sudah diproses oleh request lain secara bersamaan
        break;
      }

      createdTransactionIds.push(createdId);
      currentNextRun = nextScheduled;
    }
  }

  return {
    processedCount: createdTransactionIds.length,
    createdTransactionIds,
  };
}
