import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  formatDisplayDateWIB,
  formatShortMonthLabelWIB,
  formatTodayLabelWIB,
  fromWibParts,
  getMonthRangeWIB,
  getWibParts,
  shiftMonthKeyWIB,
  WIB_TIMEZONE,
} from "@/lib/date";
import { formatRupiah } from "@/lib/format";
import { executeDueRecurringTransactions } from "@/lib/recurring-engine";
import {
  DashboardCashFlowPointDTO,
  DashboardInsightDTO,
  DashboardWalletSliceDTO,
  parseNotifKeywords,
  parseSplitItems,
  ReportCategorySliceDTO,
  WalletDTO,
  WalletType,
} from "@/lib/types";
import {
  serializeTransaction,
  TRANSACTION_INCLUDE,
} from "@/lib/transaction-query";

const ALLOCATION_PALETTE = [
  "#7C63F0",
  "#F97316",
  "#0EA5E9",
  "#10B981",
  "#EC4899",
  "#64748B",
];

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const monthParam = searchParams.get("month");
    const currentRange = getMonthRangeWIB(monthParam);
    const { start, end, monthKey, label: monthLabel } = currentRange;

    const prevKey = shiftMonthKeyWIB(monthKey, -1);
    const prevRange = getMonthRangeWIB(prevKey);

    // Rentang 12 bulan terakhir berakhir di bulan terpilih (WIB)
    const twelveMonthKeys: string[] = [];
    for (let offset = -11; offset <= 0; offset += 1) {
      twelveMonthKeys.push(shiftMonthKeyWIB(monthKey, offset));
    }
    const twelveMonthRanges = twelveMonthKeys.map((k) => getMonthRangeWIB(k));
    const overallStart = twelveMonthRanges[0].start;
    const overallEnd = twelveMonthRanges[twelveMonthRanges.length - 1].end;

    // Eksekusi transaksi berulang yang jatuh tempo secara atomik (anti-duplikasi)
    let autoProcessedRecurringCount = 0;
    try {
      const recurringResult = await executeDueRecurringTransactions();
      autoProcessedRecurringCount = recurringResult.processedCount;
    } catch (recErr) {
      console.error("Auto recurring execution error:", recErr);
    }

    const [
      activeWallets,
      twelveMonthTxs,
      recentRows,
      savingsGoals,
      categories,
      activeRecurring,
      openDebts,
      pendingInboxCount,
    ] = await Promise.all([
      prisma.wallet.findMany({
        where: { isArchived: false },
        orderBy: [{ createdAt: "asc" }],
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
      prisma.transaction.findMany({
        take: 6,
        orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
        include: TRANSACTION_INCLUDE,
      }),
      prisma.savingsGoal.findMany({
        include: {
          wallet: {
            select: {
              id: true,
              includeInTotal: true,
              isArchived: true,
            },
          },
        },
      }),
      prisma.category.findMany({
        where: { isArchived: false },
        select: {
          id: true,
          name: true,
          type: true,
          color: true,
          monthlyBudget: true,
        },
      }),
      prisma.recurringTransaction.findMany({
        where: { isActive: true },
        orderBy: [{ nextRunDate: "asc" }],
        take: 3,
      }),
      prisma.debtRecord.findMany({
        where: { status: { in: ["unpaid", "partial"] } },
        orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
        take: 3,
      }),
      prisma.transaction.count({
        where: { status: "needs_review" },
      }),
    ]);

    let totalBalance = 0;
    let excludedBalance = 0;

    const wallets: WalletDTO[] = activeWallets.map((w) => {
      const bal = Number(w.balance);
      if (w.includeInTotal) {
        totalBalance += bal;
      } else {
        excludedBalance += bal;
      }
      return {
        id: w.id,
        name: w.name,
        type: w.type as WalletType,
        balance: bal,
        notifKeywords: parseNotifKeywords(w.notifKeywords),
        includeInTotal: w.includeInTotal,
        isArchived: w.isArchived,
        createdAt: w.createdAt.toISOString(),
        updatedAt: w.updatedAt.toISOString(),
      };
    });

    // Alokasi saldo dompet positif yang masuk total
    const positiveIncludedWallets = wallets
      .filter((w) => w.includeInTotal && w.balance > 0)
      .sort((a, b) => b.balance - a.balance);
    const positiveWalletTotal = positiveIncludedWallets.reduce(
      (sum, w) => sum + w.balance,
      0
    );
    const walletAllocation: DashboardWalletSliceDTO[] =
      positiveIncludedWallets.map((w, idx) => ({
        id: w.id,
        name: w.name,
        type: w.type,
        balance: w.balance,
        percentage:
          positiveWalletTotal > 0
            ? Number(((w.balance / positiveWalletTotal) * 100).toFixed(1))
            : 0,
        color: ALLOCATION_PALETTE[idx % ALLOCATION_PALETTE.length],
      }));

    // Hitung saldo yang dialokasikan ke target tabungan
    let allocatedBalance = 0;
    for (const goal of savingsGoals) {
      const current = Number(goal.currentAmount);
      if (current <= 0) continue;
      if (!goal.wallet) {
        allocatedBalance += current;
      } else if (!goal.wallet.isArchived && goal.wallet.includeInTotal) {
        allocatedBalance += current;
      }
    }
    const freeBalance = totalBalance - allocatedBalance;

    // Agregat 12 bulan & harian bulan terpilih (WIB)
    const monthBuckets = new Map<
      string,
      { income: number; expense: number; transactionCount: number }
    >();
    for (const k of twelveMonthKeys) {
      monthBuckets.set(k, { income: 0, expense: 0, transactionCount: 0 });
    }

    const [selYear, selMonth] = monthKey.split("-").map(Number);
    const daysInSelectedMonth = new Date(
      Date.UTC(selYear, selMonth, 0)
    ).getUTCDate();
    const dailyBuckets = new Map<
      number,
      { income: number; expense: number; transactionCount: number }
    >();
    for (let d = 1; d <= daysInSelectedMonth; d += 1) {
      dailyBuckets.set(d, { income: 0, expense: 0, transactionCount: 0 });
    }

    const categoryMap = new Map(categories.map((c) => [c.id, c]));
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

    let monthlyIncome = 0;
    let monthlyExpense = 0;
    let monthlyTransferAdminFees = 0;
    let monthlyTransactionCount = 0;

    const currentStartMs = start.getTime();
    const currentEndMs = end.getTime();

    for (const tx of twelveMonthTxs) {
      const txMs = tx.transactionDate.getTime();
      const amt = Number(tx.amount);
      const fee = Number(tx.adminFee);

      const matchedRange = twelveMonthRanges.find(
        (r) => txMs >= r.start.getTime() && txMs <= r.end.getTime()
      );
      if (matchedRange) {
        const b = monthBuckets.get(matchedRange.monthKey);
        if (b) {
          b.transactionCount += 1;
          if (tx.type === "income") {
            b.income += amt;
          } else if (tx.type === "expense") {
            b.expense += amt;
          } else if (tx.type === "transfer" && fee > 0) {
            b.expense += fee;
          }
        }
      }

      if (txMs >= currentStartMs && txMs <= currentEndMs) {
        monthlyTransactionCount += 1;
        const { day } = getWibParts(tx.transactionDate);
        const dayBucket = dailyBuckets.get(day);
        if (dayBucket) dayBucket.transactionCount += 1;

        if (tx.type === "income") {
          monthlyIncome += amt;
          if (dayBucket) dayBucket.income += amt;
        } else if (tx.type === "expense") {
          monthlyExpense += amt;
          if (dayBucket) dayBucket.expense += amt;

          const splitItems = parseSplitItems(tx.itemsJson);
          if (splitItems.length > 0) {
            for (const item of splitItems) {
              addCategoryExpense(
                item.categoryId ?? tx.categoryId ?? null,
                item.categoryName || "Tanpa Kategori",
                "#64748B",
                item.amount
              );
            }
          } else {
            addCategoryExpense(
              tx.categoryId ?? null,
              "Tanpa Kategori",
              "#64748B",
              amt
            );
          }
        } else if (tx.type === "transfer" && fee > 0) {
          monthlyTransferAdminFees += fee;
          monthlyExpense += fee;
          if (dayBucket) dayBucket.expense += fee;
          addCategoryExpense(null, "Biaya Admin Transfer", "#64748B", fee);
        }
      }
    }

    const prevTotals = monthBuckets.get(prevKey) ?? { income: 0, expense: 0 };
    const previousMonthlyIncome = prevTotals.income;
    const previousMonthlyExpense = prevTotals.expense;

    const incomeChangePct =
      previousMonthlyIncome > 0
        ? Number(
            (
              ((monthlyIncome - previousMonthlyIncome) /
                previousMonthlyIncome) *
              100
            ).toFixed(1)
          )
        : null;

    const expenseChangePct =
      previousMonthlyExpense > 0
        ? Number(
            (
              ((monthlyExpense - previousMonthlyExpense) /
                previousMonthlyExpense) *
              100
            ).toFixed(1)
          )
        : null;

    const savingsRate =
      monthlyIncome > 0
        ? Number(
            (((monthlyIncome - monthlyExpense) / monthlyIncome) * 100).toFixed(
              1
            )
          )
        : null;

    const previousSavingsRate =
      previousMonthlyIncome > 0
        ? Number(
            (
              ((previousMonthlyIncome - previousMonthlyExpense) /
                previousMonthlyIncome) *
              100
            ).toFixed(1)
          )
        : null;

    const savingsRateDiff =
      savingsRate !== null && previousSavingsRate !== null
        ? Number((savingsRate - previousSavingsRate).toFixed(1))
        : null;

    const cashFlow12Months: DashboardCashFlowPointDTO[] = twelveMonthRanges.map(
      (r) => {
        const b = monthBuckets.get(r.monthKey) ?? {
          income: 0,
          expense: 0,
          transactionCount: 0,
        };
        const shortMonthOnly = formatShortMonthLabelWIB(r.monthKey).split(" ")[0];
        return {
          key: r.monthKey,
          label: shortMonthOnly,
          fullLabel: r.label,
          income: b.income,
          expense: b.expense,
          net: b.income - b.expense,
          transactionCount: b.transactionCount,
        };
      }
    );

    const cashFlowDaily: DashboardCashFlowPointDTO[] = Array.from(
      dailyBuckets.entries()
    ).map(([day, b]) => {
      const dateObj = fromWibParts(selYear, selMonth, day, 12, 0, 0, 0);
      const weekdayLabel = new Intl.DateTimeFormat("id-ID", {
        timeZone: WIB_TIMEZONE,
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(dateObj);
      return {
        key: `${monthKey}-${String(day).padStart(2, "0")}`,
        label: String(day),
        fullLabel: weekdayLabel,
        income: b.income,
        expense: b.expense,
        net: b.income - b.expense,
        transactionCount: b.transactionCount,
        startDay: day,
        endDay: day,
      };
    });

    // Agregasi per minggu dalam bulan terpilih (M1: 1-7, M2: 8-14, M3: 15-21, M4: 22-28, M5: 29-akhir)
    const cashFlowWeekly: DashboardCashFlowPointDTO[] = [];
    for (let startDay = 1, weekIdx = 1; startDay <= daysInSelectedMonth; startDay += 7, weekIdx += 1) {
      const endDay = Math.min(startDay + 6, daysInSelectedMonth);
      let weekIncome = 0;
      let weekExpense = 0;
      let weekTxCount = 0;
      for (let d = startDay; d <= endDay; d += 1) {
        const db = dailyBuckets.get(d);
        if (db) {
          weekIncome += db.income;
          weekExpense += db.expense;
          weekTxCount += db.transactionCount;
        }
      }
      cashFlowWeekly.push({
        key: `${monthKey}-w${weekIdx}`,
        label: `M${weekIdx} (${startDay}-${endDay})`,
        fullLabel: `Minggu ${weekIdx} (${startDay}-${endDay} ${monthLabel})`,
        income: weekIncome,
        expense: weekExpense,
        net: weekIncome - weekExpense,
        transactionCount: weekTxCount,
        startDay,
        endDay,
      });
    }

    const expenseByCategory: ReportCategorySliceDTO[] = Array.from(
      categoryExpenseTotals.values()
    )
      .sort((a, b) => b.amount - a.amount)
      .map((item, idx) => ({
        categoryId: item.categoryId,
        name: item.name,
        color:
          item.color && item.color !== "#64748B"
            ? item.color
            : ALLOCATION_PALETTE[idx % ALLOCATION_PALETTE.length],
        amount: item.amount,
        percentage:
          monthlyExpense > 0
            ? Number(((item.amount / monthlyExpense) * 100).toFixed(1))
            : 0,
      }));

    // Bangun ringkasan / pengingat otomatis berbasis data real DB
    const insights: DashboardInsightDTO[] = [];

    if (pendingInboxCount > 0) {
      insights.push({
        id: "inbox-pending",
        text: `Ada ${pendingInboxCount} transaksi notifikasi yang menunggu konfirmasi kategori.`,
        actionLabel: "Tinjau Inbox",
        actionHref: "/inbox",
        tone: "warning",
      });
    }

    // Cek anggaran yang mendekati atau melewati batas (>= 80%)
    const budgetAlerts = categories
      .filter(
        (c) =>
          c.type === "expense" &&
          c.monthlyBudget !== null &&
          Number(c.monthlyBudget) > 0
      )
      .map((c) => {
        const budget = Number(c.monthlyBudget);
        const spent = categoryExpenseTotals.get(c.id)?.amount ?? 0;
        const pct = Math.round((spent / budget) * 100);
        return { id: c.id, name: c.name, budget, spent, pct };
      })
      .filter((b) => b.pct >= 80)
      .sort((a, b) => b.pct - a.pct);

    if (budgetAlerts.length > 0) {
      const topAlert = budgetAlerts[0];
      insights.push({
        id: `budget-${topAlert.id}`,
        text:
          topAlert.pct >= 100
            ? `Anggaran ${topAlert.name} melebihi batas (${topAlert.pct}%, terpakai ${formatRupiah(topAlert.spent)}).`
            : `Anggaran ${topAlert.name} sudah terpakai ${topAlert.pct}% dari batas ${formatRupiah(topAlert.budget)}.`,
        actionLabel: "Lihat Anggaran",
        actionHref: "/budgets",
        tone: "warning",
      });
    }

    // Jadwal transaksi berulang terdekat
    if (activeRecurring.length > 0 && insights.length < 3) {
      const nextRec = activeRecurring[0];
      insights.push({
        id: `recurring-${nextRec.id}`,
        text: `Jadwal rutin '${nextRec.title}' sebesar ${formatRupiah(Number(nextRec.amount))} dijadwalkan pada ${formatDisplayDateWIB(nextRec.nextRunDate)}.`,
        actionLabel: "Lihat Jadwal",
        actionHref: "/recurring",
        tone: "neutral",
      });
    }

    // Catatan hutang/piutang belum lunas
    if (openDebts.length > 0 && insights.length < 3) {
      const debt = openDebts[0];
      const remaining = Math.max(
        0,
        Number(debt.totalAmount) - Number(debt.paidAmount)
      );
      const kind = debt.type === "payable" ? "Hutang" : "Piutang";
      const dueStr = debt.dueDate
        ? ` (tenggat ${formatDisplayDateWIB(debt.dueDate)})`
        : "";
      insights.push({
        id: `debt-${debt.id}`,
        text: `${kind} ${debt.personName} masih tersisa ${formatRupiah(remaining)}${dueStr}.`,
        actionLabel: "Lihat Hutang",
        actionHref: "/debts",
        tone: debt.type === "payable" ? "warning" : "neutral",
      });
    }

    // Kategori pengeluaran terbesar atau tren bulan ini vs bulan lalu
    if (expenseByCategory.length > 0 && insights.length < 3) {
      const topCat = expenseByCategory[0];
      insights.push({
        id: "top-expense-cat",
        text: `Pengeluaran terbesar bulan ini ada di kategori ${topCat.name} sebesar ${formatRupiah(topCat.amount)} (${topCat.percentage}%).`,
        actionLabel: "Lihat Laporan",
        actionHref: "/reports",
        tone: "neutral",
      });
    }

    if (expenseChangePct !== null && insights.length < 3) {
      const direction =
        expenseChangePct < 0
          ? `turun ${Math.abs(expenseChangePct)}%`
          : `naik ${expenseChangePct}%`;
      insights.push({
        id: "expense-trend",
        text: `Total pengeluaran bulan ini ${direction} dibandingkan ${prevRange.label}.`,
        actionLabel: "Lihat Analisis",
        actionHref: "/reports",
        tone: expenseChangePct <= 0 ? "positive" : "warning",
      });
    }

    return NextResponse.json({
      monthKey,
      monthLabel,
      todayLabel: formatTodayLabelWIB(),
      totalBalance,
      excludedBalance,
      allocatedBalance,
      freeBalance,
      activeGoalsCount: savingsGoals.length,
      autoProcessedRecurringCount,
      monthlyIncome,
      monthlyExpense,
      monthlyTransferAdminFees,
      monthlyNet: monthlyIncome - monthlyExpense,
      monthlyTransactionCount,
      previousMonthLabel: prevRange.label,
      previousMonthlyIncome,
      previousMonthlyExpense,
      incomeChangePct,
      expenseChangePct,
      savingsRate,
      previousSavingsRate,
      savingsRateDiff,
      cashFlow12Months,
      cashFlowWeekly,
      cashFlowDaily,
      expenseByCategory,
      walletAllocation,
      insights: insights.slice(0, 3),
      wallets,
      recentTransactions: recentRows.map(serializeTransaction),
    });
  } catch (error) {
    console.error("GET /api/dashboard error:", error);
    return NextResponse.json(
      { error: "Gagal memuat ringkasan dashboard." },
      { status: 500 }
    );
  }
}
