import { Prisma } from "@prisma/client";
import { getEndOfDayWIB, getRemainingMonthsWIB } from "@/lib/date";
import {
  DebtRecordDTO,
  DebtStatus,
  DebtType,
  RecurringFrequency,
  RecurringTransactionDTO,
  SavingsGoalDTO,
} from "@/lib/types";

export const DEBT_INCLUDE = {
  payments: {
    orderBy: [{ paymentDate: "desc" as const }, { createdAt: "desc" as const }],
    include: {
      transaction: {
        select: {
          id: true,
          wallet: { select: { name: true } },
        },
      },
    },
  },
} satisfies Prisma.DebtRecordInclude;

export type DebtWithPayments = Prisma.DebtRecordGetPayload<{
  include: typeof DEBT_INCLUDE;
}>;

export function serializeDebt(row: DebtWithPayments): DebtRecordDTO {
  const totalAmount = Number(row.totalAmount);
  const paidAmount = Number(row.paidAmount);
  return {
    id: row.id,
    personName: row.personName,
    type: row.type as DebtType,
    totalAmount,
    paidAmount,
    remainingAmount: Math.max(0, totalAmount - paidAmount),
    dueDate: row.dueDate ? row.dueDate.toISOString() : null,
    notes: row.notes,
    status: row.status as DebtStatus,
    payments: row.payments.map((p) => ({
      id: p.id,
      debtId: p.debtId,
      transactionId: p.transactionId,
      walletName: p.transaction?.wallet?.name ?? null,
      amount: Number(p.amount),
      paymentDate: p.paymentDate.toISOString(),
      notes: p.notes,
      createdAt: p.createdAt.toISOString(),
    })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function computeDebtStatus(
  paidAmount: number,
  totalAmount: number
): DebtStatus {
  if (paidAmount <= 0.001) return "unpaid";
  if (paidAmount + 0.001 >= totalAmount) return "paid";
  return "partial";
}

export const RECURRING_INCLUDE = {
  wallet: { select: { id: true, name: true } },
  category: { select: { id: true, name: true, icon: true } },
} satisfies Prisma.RecurringTransactionInclude;

export type RecurringWithRelations = Prisma.RecurringTransactionGetPayload<{
  include: typeof RECURRING_INCLUDE;
}>;

export function serializeRecurring(
  row: RecurringWithRelations
): RecurringTransactionDTO {
  const cutoff = getEndOfDayWIB();
  return {
    id: row.id,
    walletId: row.walletId,
    walletName: row.wallet.name,
    categoryId: row.categoryId,
    categoryName: row.category?.name ?? null,
    categoryIcon: row.category?.icon ?? null,
    type: row.type as "income" | "expense",
    amount: Number(row.amount),
    title: row.title,
    frequency: row.frequency as RecurringFrequency,
    nextRunDate: row.nextRunDate.toISOString(),
    lastProcessedKey: row.lastProcessedKey,
    isActive: row.isActive,
    isDueToday: row.isActive && row.nextRunDate.getTime() <= cutoff.getTime(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const GOAL_INCLUDE = {
  wallet: {
    select: {
      id: true,
      name: true,
      includeInTotal: true,
    },
  },
} satisfies Prisma.SavingsGoalInclude;

export type GoalWithWallet = Prisma.SavingsGoalGetPayload<{
  include: typeof GOAL_INCLUDE;
}>;

export function serializeGoal(row: GoalWithWallet): SavingsGoalDTO {
  const targetAmount = Number(row.targetAmount);
  const currentAmount = Number(row.currentAmount);
  const remainingAmount = Math.max(0, targetAmount - currentAmount);
  const percentage =
    targetAmount > 0
      ? Math.min(100, Math.round((currentAmount / targetAmount) * 100))
      : 0;

  let monthsRemaining: number | null = null;
  let estimatedMonthlyDeposit: number | null = null;

  if (row.deadline && remainingAmount > 0) {
    const months = getRemainingMonthsWIB(row.deadline);
    monthsRemaining = months;
    estimatedMonthlyDeposit =
      months > 0 ? Math.ceil(remainingAmount / months) : remainingAmount;
  }

  return {
    id: row.id,
    walletId: row.walletId,
    walletName: row.wallet?.name ?? null,
    walletIncludeInTotal: row.wallet?.includeInTotal ?? null,
    name: row.name,
    targetAmount,
    currentAmount,
    remainingAmount,
    percentage,
    deadline: row.deadline ? row.deadline.toISOString() : null,
    estimatedMonthlyDeposit,
    monthsRemaining,
    icon: row.icon,
    color: row.color,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
