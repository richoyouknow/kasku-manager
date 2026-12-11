import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getMonthRangeWIB } from "@/lib/date";
import { BudgetItemDTO, parseSplitItems } from "@/lib/types";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const monthParam = searchParams.get("month");
    const { start, end, monthKey, label: monthLabel } = getMonthRangeWIB(monthParam);

    const [expenseCategories, monthExpenses] = await Promise.all([
      prisma.category.findMany({
        where: { type: "expense", isArchived: false },
        orderBy: [{ name: "asc" }],
      }),
      prisma.transaction.findMany({
        where: {
          type: "expense",
          transactionDate: {
            gte: start,
            lte: end,
          },
        },
        select: {
          categoryId: true,
          amount: true,
          itemsJson: true,
        },
      }),
    ]);

    const spentMap = new Map<string, number>();
    let totalSpentAll = 0;

    for (const tx of monthExpenses) {
      const txAmount = Number(tx.amount);
      totalSpentAll += txAmount;
      const items = parseSplitItems(tx.itemsJson);

      if (items.length > 0) {
        for (const item of items) {
          const catId = item.categoryId || tx.categoryId;
          if (catId) {
            spentMap.set(catId, (spentMap.get(catId) ?? 0) + item.amount);
          }
        }
      } else if (tx.categoryId) {
        spentMap.set(tx.categoryId, (spentMap.get(tx.categoryId) ?? 0) + txAmount);
      }
    }

    let totalBudget = 0;
    let totalSpentBudgeted = 0;
    let safeCount = 0;
    let warningCount = 0;
    let overCount = 0;

    const items: BudgetItemDTO[] = expenseCategories.map((cat) => {
      const monthlyBudget = cat.monthlyBudget ? Number(cat.monthlyBudget) : null;
      const spent = spentMap.get(cat.id) ?? 0;

      if (monthlyBudget !== null && monthlyBudget > 0) {
        totalBudget += monthlyBudget;
        totalSpentBudgeted += spent;
        const pct = (spent / monthlyBudget) * 100;
        const status: BudgetItemDTO["status"] =
          pct >= 100 ? "over" : pct >= 80 ? "warning" : "safe";

        if (status === "over") overCount += 1;
        else if (status === "warning") warningCount += 1;
        else safeCount += 1;

        return {
          categoryId: cat.id,
          name: cat.name,
          icon: cat.icon,
          color: cat.color,
          monthlyBudget,
          spent,
          remaining: monthlyBudget - spent,
          overAmount: spent > monthlyBudget ? spent - monthlyBudget : 0,
          percentage: pct,
          status,
        };
      }

      return {
        categoryId: cat.id,
        name: cat.name,
        icon: cat.icon,
        color: cat.color,
        monthlyBudget: null,
        spent,
        remaining: null,
        overAmount: 0,
        percentage: null,
        status: "unset",
      };
    });

    // Urutkan kategori beranggaran dulu berdasarkan persentase tertinggi, lalu kategori tanpa anggaran
    items.sort((a, b) => {
      const aHas = a.monthlyBudget !== null;
      const bHas = b.monthlyBudget !== null;
      if (aHas && !bHas) return -1;
      if (!aHas && bHas) return 1;
      if (aHas && bHas) {
        return (b.percentage ?? 0) - (a.percentage ?? 0);
      }
      return b.spent - a.spent || a.name.localeCompare(b.name, "id");
    });

    return NextResponse.json({
      monthKey,
      monthLabel,
      totalBudget,
      totalSpentBudgeted,
      totalSpentAll,
      safeCount,
      warningCount,
      overCount,
      items,
    });
  } catch (error) {
    console.error("GET /api/budgets error:", error);
    return NextResponse.json(
      { error: "Gagal memuat data anggaran bulanan." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const categoryId =
      typeof body?.categoryId === "string" ? body.categoryId.trim() : "";

    if (!categoryId) {
      return NextResponse.json(
        { error: "Kategori wajib dipilih." },
        { status: 400 }
      );
    }

    const category = await prisma.category.findUnique({
      where: { id: categoryId },
    });

    if (!category) {
      return NextResponse.json(
        { error: "Kategori tidak ditemukan." },
        { status: 404 }
      );
    }

    if (category.type !== "expense") {
      return NextResponse.json(
        { error: "Anggaran bulanan hanya berlaku untuk kategori pengeluaran." },
        { status: 400 }
      );
    }

    const rawBudget = body?.monthlyBudget;
    let nextBudget: Prisma.Decimal | null = null;

    if (rawBudget !== null && rawBudget !== "" && rawBudget !== undefined) {
      const num = Number(rawBudget);
      if (!Number.isFinite(num) || num <= 0) {
        return NextResponse.json(
          { error: "Batas anggaran bulanan harus lebih besar dari 0." },
          { status: 400 }
        );
      }
      nextBudget = new Prisma.Decimal(num.toFixed(2));
    }

    const updated = await prisma.category.update({
      where: { id: categoryId },
      data: { monthlyBudget: nextBudget },
    });

    return NextResponse.json({
      categoryId: updated.id,
      monthlyBudget: updated.monthlyBudget ? Number(updated.monthlyBudget) : null,
      message: nextBudget
        ? `Anggaran untuk "${updated.name}" berhasil disimpan.`
        : `Batas anggaran untuk "${updated.name}" telah dihapus.`,
    });
  } catch (error) {
    console.error("PATCH /api/budgets error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui anggaran bulanan." },
      { status: 500 }
    );
  }
}
