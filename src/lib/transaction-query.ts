import { Prisma } from "@prisma/client";
import {
  getMonthRangeWIB,
  parseEndOfDayWIB,
  parseStartOfDayWIB,
} from "@/lib/date";
import { parseSplitItems, TransactionDTO, TransactionSource, TransactionType } from "@/lib/types";

export const TRANSACTION_INCLUDE = {
  wallet: { select: { id: true, name: true, type: true } },
  targetWallet: { select: { id: true, name: true, type: true } },
  category: { select: { id: true, name: true, icon: true, color: true } },
} satisfies Prisma.TransactionInclude;

export type TransactionWithRelations = Prisma.TransactionGetPayload<{
  include: typeof TRANSACTION_INCLUDE;
}>;

export function serializeTransaction(
  row: TransactionWithRelations
): TransactionDTO {
  return {
    id: row.id,
    walletId: row.walletId,
    walletName: row.wallet.name,
    walletType: row.wallet.type,
    targetWalletId: row.targetWalletId,
    targetWalletName: row.targetWallet?.name ?? null,
    categoryId: row.categoryId,
    categoryName: row.category?.name ?? null,
    categoryIcon: row.category?.icon ?? null,
    categoryColor: row.category?.color ?? null,
    type: row.type as TransactionType,
    amount: Number(row.amount),
    adminFee: Number(row.adminFee),
    title: row.title,
    notes: row.notes,
    items: parseSplitItems(row.itemsJson),
    source: row.source as TransactionSource,
    status: row.status,
    transactionDate: row.transactionDate.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function buildTransactionWhere(
  searchParams: URLSearchParams
): Prisma.TransactionWhereInput {
  const andConditions: Prisma.TransactionWhereInput[] = [];

  const q = searchParams.get("q")?.trim();
  if (q) {
    andConditions.push({
      OR: [
        { title: { contains: q } },
        { notes: { contains: q } },
        { itemsJson: { contains: q } },
        { wallet: { name: { contains: q } } },
        { targetWallet: { name: { contains: q } } },
        { category: { name: { contains: q } } },
      ],
    });
  }

  const startDateStr = searchParams.get("startDate")?.trim();
  const endDateStr = searchParams.get("endDate")?.trim();
  const monthStr = searchParams.get("month")?.trim();

  if (startDateStr || endDateStr) {
    const dateFilter: Prisma.DateTimeFilter = {};
    if (startDateStr) {
      const start = parseStartOfDayWIB(startDateStr);
      if (start) dateFilter.gte = start;
    }
    if (endDateStr) {
      const end = parseEndOfDayWIB(endDateStr);
      if (end) dateFilter.lte = end;
    }
    if (dateFilter.gte || dateFilter.lte) {
      andConditions.push({ transactionDate: dateFilter });
    }
  } else if (monthStr && monthStr !== "all") {
    const { start, end } = getMonthRangeWIB(monthStr);
    andConditions.push({
      transactionDate: {
        gte: start,
        lte: end,
      },
    });
  }

  const walletId = searchParams.get("walletId")?.trim();
  if (walletId && walletId !== "all") {
    andConditions.push({
      OR: [{ walletId }, { targetWalletId: walletId }],
    });
  }

  const categoryId = searchParams.get("categoryId")?.trim();
  if (categoryId && categoryId !== "all") {
    andConditions.push({
      OR: [
        { categoryId },
        { itemsJson: { contains: categoryId } },
      ],
    });
  }

  const type = searchParams.get("type")?.trim();
  if (type && ["income", "expense", "transfer"].includes(type)) {
    andConditions.push({ type });
  }

  const source = searchParams.get("source")?.trim();
  if (
    source &&
    ["manual", "receipt_scan", "notification", "recurring"].includes(source)
  ) {
    andConditions.push({ source });
  }

  return andConditions.length > 0 ? { AND: andConditions } : {};
}
