import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  formatShortMonthLabelWIB,
  getMonthRangeWIB,
  shiftMonthKeyWIB,
} from "@/lib/date";
import {
  parseSplitItems,
  ReportCategorySliceDTO,
  ReportMonthPointDTO,
} from "@/lib/types";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const monthParam = searchParams.get("month");

    const currentRange = getMonthRangeWIB(monthParam);
    const prevKey = shiftMonthKeyWIB(currentRange.monthKey, -1);
    const prevRange = getMonthRangeWIB(prevKey);

    // 6 bulan terakhir berakhir di bulan terpilih
    const sixMonthKeys: string[] = [];
    for (let offset = -5; offset <= 0; offset += 1) {
      sixMonthKeys.push(shiftMonthKeyWIB(currentRange.monthKey, offset));
    }
    const sixMonthRanges = sixMonthKeys.map((k) => getMonthRangeWIB(k));
    const overallStart = sixMonthRanges[0].start;
    const overallEnd = sixMonthRanges[sixMonthRanges.length - 1].end;

    const [categories, sixMonthTxs] = await Promise.all([
      prisma.category.findMany({
        select: { id: true, name: true, color: true },
      }),
      prisma.transaction.findMany({
        where: {
          transactionDate: {
            gte: overallStart,
            lte: overallEnd,
          },
        },
        select: {
          type: true,
          amount: true,
          adminFee: true,
          categoryId: true,
          itemsJson: true,
          transactionDate: true,
        },
      }),
    ]);

    const categoryMap = new Map(categories.map((c) => [c.id, c]));

    // 1. Inisialisasi agregat 6 bulan
    const monthBuckets = new Map<
      string,
      { income: number; expense: number }
    >();
    for (const k of sixMonthKeys) {
      monthBuckets.set(k, { income: 0, expense: 0 });
    }

    // 2. Agregat pengeluaran per kategori untuk bulan terpilih
    const categoryExpenseTotals = new Map<
      string,
      { categoryId: string | null; name: string; color: string; amount: number }
    >();

    function addCategoryExpense(
      catId: string | null,
      fallbackName: string,
      fallbackColor: string,
      amount: number
    ) {
      if (amount <= 0) return;
      const key = catId ?? `fallback:${fallbackName}`;
      const existing = categoryExpenseTotals.get(key);
      if (existing) {
        existing.amount += amount;
        return;
      }
      const meta = catId ? categoryMap.get(catId) : null;
      categoryExpenseTotals.set(key, {
        categoryId: catId,
        name: meta?.name ?? fallbackName,
        color: meta?.color ?? fallbackColor,
        amount,
      });
    }

    for (const tx of sixMonthTxs) {
      const txTime = tx.transactionDate.getTime();
      const amount = Number(tx.amount);
      const adminFee = Number(tx.adminFee);

      // Cocokkan ke bucket bulan WIB
      const matchedRange = sixMonthRanges.find(
        (r) => txTime >= r.start.getTime() && txTime <= r.end.getTime()
      );
      if (!matchedRange) continue;

      const bucket = monthBuckets.get(matchedRange.monthKey);
      if (bucket) {
        if (tx.type === "income") {
          bucket.income += amount;
        } else if (tx.type === "expense") {
          bucket.expense += amount;
        } else if (tx.type === "transfer" && adminFee > 0) {
          bucket.expense += adminFee;
        }
      }

      // Hitung donut chart hanya untuk bulan terpilih
      if (matchedRange.monthKey === currentRange.monthKey) {
        if (tx.type === "expense") {
          const splitItems = parseSplitItems(tx.itemsJson);
          if (splitItems.length > 0) {
            for (const item of splitItems) {
              addCategoryExpense(
                item.categoryId ?? tx.categoryId ?? null,
                item.categoryName || "Tanpa Kategori",
                "#4E5A56",
                item.amount
              );
            }
          } else {
            addCategoryExpense(
              tx.categoryId ?? null,
              "Tanpa Kategori",
              "#4E5A56",
              amount
            );
          }
        } else if (tx.type === "transfer" && adminFee > 0) {
          addCategoryExpense(null, "Biaya Admin Transfer", "#5A6562", adminFee);
        }
      }
    }

    const sixMonthSeries: ReportMonthPointDTO[] = sixMonthRanges.map((r) => {
      const b = monthBuckets.get(r.monthKey) ?? { income: 0, expense: 0 };
      return {
        monthKey: r.monthKey,
        shortLabel: formatShortMonthLabelWIB(r.monthKey),
        fullLabel: r.label,
        income: b.income,
        expense: b.expense,
        net: b.income - b.expense,
      };
    });

    const currentTotals = monthBuckets.get(currentRange.monthKey) ?? {
      income: 0,
      expense: 0,
    };
    const previousTotals = monthBuckets.get(prevRange.monthKey) ?? {
      income: 0,
      expense: 0,
    };

    const totalCurrentExpense = currentTotals.expense;
    const expenseByCategory: ReportCategorySliceDTO[] = Array.from(
      categoryExpenseTotals.values()
    )
      .sort((a, b) => b.amount - a.amount)
      .map((item) => ({
        categoryId: item.categoryId,
        name: item.name,
        color: item.color,
        amount: item.amount,
        percentage:
          totalCurrentExpense > 0
            ? Number(((item.amount / totalCurrentExpense) * 100).toFixed(1))
            : 0,
      }));

    const expenseDiffAmount = currentTotals.expense - previousTotals.expense;
    const expenseDiffPercent =
      previousTotals.expense > 0
        ? Number(((expenseDiffAmount / previousTotals.expense) * 100).toFixed(1))
        : null;

    const incomeDiffAmount = currentTotals.income - previousTotals.income;
    const incomeDiffPercent =
      previousTotals.income > 0
        ? Number(((incomeDiffAmount / previousTotals.income) * 100).toFixed(1))
        : null;

    return NextResponse.json({
      monthKey: currentRange.monthKey,
      monthLabel: currentRange.label,
      previousMonthKey: prevRange.monthKey,
      previousMonthLabel: prevRange.label,
      currentIncome: currentTotals.income,
      currentExpense: currentTotals.expense,
      currentNet: currentTotals.income - currentTotals.expense,
      previousIncome: previousTotals.income,
      previousExpense: previousTotals.expense,
      expenseDiffAmount,
      expenseDiffPercent,
      incomeDiffAmount,
      incomeDiffPercent,
      expenseByCategory,
      sixMonthSeries,
    });
  } catch (error) {
    console.error("GET /api/reports error:", error);
    return NextResponse.json(
      { error: "Gagal menyusun laporan analitik." },
      { status: 500 }
    );
  }
}
