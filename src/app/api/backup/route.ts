import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatDateInputWIB, WIB_TIMEZONE } from "@/lib/date";

function toDecimalString(val: Prisma.Decimal | number | string | null): string | null {
  if (val === null || val === undefined) return null;
  return new Prisma.Decimal(val).toFixed(2);
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const summaryOnly = searchParams.get("summary") === "true";

    if (summaryOnly) {
      const [
        wallets,
        categories,
        transactions,
        debts,
        debtPayments,
        recurring,
        goals,
      ] = await Promise.all([
        prisma.wallet.count(),
        prisma.category.count(),
        prisma.transaction.count(),
        prisma.debtRecord.count(),
        prisma.debtPayment.count(),
        prisma.recurringTransaction.count(),
        prisma.savingsGoal.count(),
      ]);

      return NextResponse.json({
        counts: {
          wallets,
          categories,
          transactions,
          debts,
          debtPayments,
          recurring,
          goals,
        },
      });
    }

    const [
      wallets,
      categories,
      transactions,
      debts,
      debtPayments,
      recurring,
      goals,
    ] = await Promise.all([
      prisma.wallet.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.category.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.transaction.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.debtRecord.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.debtPayment.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.recurringTransaction.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.savingsGoal.findMany({ orderBy: { createdAt: "asc" } }),
    ]);

    const payload = {
      schemaVersion: 1,
      app: "KasKu",
      exportedAt: new Date().toISOString(),
      timezone: WIB_TIMEZONE,
      counts: {
        wallets: wallets.length,
        categories: categories.length,
        transactions: transactions.length,
        debts: debts.length,
        debtPayments: debtPayments.length,
        recurring: recurring.length,
        goals: goals.length,
      },
      data: {
        wallets: wallets.map((w) => ({
          id: w.id,
          name: w.name,
          type: w.type,
          balance: toDecimalString(w.balance),
          notifKeywords: w.notifKeywords,
          includeInTotal: w.includeInTotal,
          isArchived: w.isArchived,
          createdAt: w.createdAt.toISOString(),
          updatedAt: w.updatedAt.toISOString(),
        })),
        categories: categories.map((c) => ({
          id: c.id,
          name: c.name,
          type: c.type,
          icon: c.icon,
          color: c.color,
          monthlyBudget: toDecimalString(c.monthlyBudget),
          isArchived: c.isArchived,
          createdAt: c.createdAt.toISOString(),
        })),
        transactions: transactions.map((t) => ({
          id: t.id,
          walletId: t.walletId,
          targetWalletId: t.targetWalletId,
          categoryId: t.categoryId,
          type: t.type,
          amount: toDecimalString(t.amount),
          adminFee: toDecimalString(t.adminFee),
          title: t.title,
          notes: t.notes,
          itemsJson: t.itemsJson,
          source: t.source,
          status: t.status,
          rawText: t.rawText,
          idempotencyHash: t.idempotencyHash,
          transactionDate: t.transactionDate.toISOString(),
          createdAt: t.createdAt.toISOString(),
          updatedAt: t.updatedAt.toISOString(),
        })),
        recurring: recurring.map((r) => ({
          id: r.id,
          walletId: r.walletId,
          categoryId: r.categoryId,
          type: r.type,
          amount: toDecimalString(r.amount),
          title: r.title,
          frequency: r.frequency,
          nextRunDate: r.nextRunDate.toISOString(),
          lastProcessedKey: r.lastProcessedKey,
          isActive: r.isActive,
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        })),
        debts: debts.map((d) => ({
          id: d.id,
          personName: d.personName,
          type: d.type,
          totalAmount: toDecimalString(d.totalAmount),
          paidAmount: toDecimalString(d.paidAmount),
          dueDate: d.dueDate ? d.dueDate.toISOString() : null,
          notes: d.notes,
          status: d.status,
          createdAt: d.createdAt.toISOString(),
          updatedAt: d.updatedAt.toISOString(),
        })),
        debtPayments: debtPayments.map((p) => ({
          id: p.id,
          debtId: p.debtId,
          transactionId: p.transactionId,
          amount: toDecimalString(p.amount),
          paymentDate: p.paymentDate.toISOString(),
          notes: p.notes,
          createdAt: p.createdAt.toISOString(),
        })),
        goals: goals.map((g) => ({
          id: g.id,
          walletId: g.walletId,
          name: g.name,
          targetAmount: toDecimalString(g.targetAmount),
          currentAmount: toDecimalString(g.currentAmount),
          deadline: g.deadline ? g.deadline.toISOString() : null,
          icon: g.icon,
          color: g.color,
          createdAt: g.createdAt.toISOString(),
          updatedAt: g.updatedAt.toISOString(),
        })),
      },
    };

    const filename = `kasku-backup-${formatDateInputWIB()}.json`;
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("GET /api/backup error:", error);
    return NextResponse.json(
      { error: "Gagal mengekspor data backup JSON." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const data = body?.data;

    if (!data || typeof data !== "object") {
      return NextResponse.json(
        { error: "Format file backup tidak valid: objek 'data' tidak ditemukan." },
        { status: 400 }
      );
    }

    const wallets = Array.isArray(data.wallets) ? data.wallets : null;
    const categories = Array.isArray(data.categories) ? data.categories : null;
    const transactions = Array.isArray(data.transactions)
      ? data.transactions
      : null;
    const debts = Array.isArray(data.debts) ? data.debts : [];
    const debtPayments = Array.isArray(data.debtPayments)
      ? data.debtPayments
      : [];
    const recurring = Array.isArray(data.recurring) ? data.recurring : [];
    const goals = Array.isArray(data.goals) ? data.goals : [];

    if (!wallets || !categories || !transactions) {
      return NextResponse.json(
        {
          error:
            "File backup harus memuat array wallets, categories, dan transactions.",
        },
        { status: 400 }
      );
    }

    // Validasi integritas relasi ID sebelum mengubah database
    const walletIds = new Set<string>();
    for (const w of wallets) {
      if (!w?.id || !w?.name || !w?.type) {
        return NextResponse.json(
          { error: "Terdapat data dompet tanpa id, name, atau type." },
          { status: 400 }
        );
      }
      walletIds.add(String(w.id));
    }

    const categoryIds = new Set<string>();
    for (const c of categories) {
      if (!c?.id || !c?.name || !c?.type) {
        return NextResponse.json(
          { error: "Terdapat data kategori tanpa id, name, atau type." },
          { status: 400 }
        );
      }
      categoryIds.add(String(c.id));
    }

    const txIds = new Set<string>();
    for (const t of transactions) {
      if (!t?.id || !t?.walletId || !t?.type || !t?.title) {
        return NextResponse.json(
          { error: "Terdapat data transaksi yang tidak lengkap." },
          { status: 400 }
        );
      }
      if (!walletIds.has(String(t.walletId))) {
        return NextResponse.json(
          {
            error: `Transaksi "${t.title}" merujuk walletId (${t.walletId}) yang tidak ada di file backup.`,
          },
          { status: 400 }
        );
      }
      if (t.targetWalletId && !walletIds.has(String(t.targetWalletId))) {
        return NextResponse.json(
          {
            error: `Transaksi "${t.title}" merujuk targetWalletId (${t.targetWalletId}) yang tidak ada di file backup.`,
          },
          { status: 400 }
        );
      }
      txIds.add(String(t.id));
    }

    const debtIds = new Set<string>();
    for (const d of debts) {
      if (!d?.id || !d?.personName || !d?.type) {
        return NextResponse.json(
          { error: "Terdapat data hutang/piutang yang tidak lengkap." },
          { status: 400 }
        );
      }
      debtIds.add(String(d.id));
    }

    for (const p of debtPayments) {
      if (!p?.id || !p?.debtId || !debtIds.has(String(p.debtId))) {
        return NextResponse.json(
          { error: "Terdapat data cicilan yang merujuk debtId tidak valid." },
          { status: 400 }
        );
      }
      if (p.transactionId && !txIds.has(String(p.transactionId))) {
        return NextResponse.json(
          { error: "Terdapat data cicilan yang merujuk transactionId tidak valid." },
          { status: 400 }
        );
      }
    }

    for (const r of recurring) {
      if (!r?.id || !r?.walletId || !walletIds.has(String(r.walletId))) {
        return NextResponse.json(
          { error: "Terdapat data transaksi berulang dengan walletId tidak valid." },
          { status: 400 }
        );
      }
    }

    // Restore atomik dalam urutan relasi parent -> child agar seluruh UUID dan FK tetap utuh
    await prisma.$transaction(async (tx) => {
      // 1. Bersihkan tabel dari child ke parent
      await tx.debtPayment.deleteMany();
      await tx.debtRecord.deleteMany();
      await tx.savingsGoal.deleteMany();
      await tx.recurringTransaction.deleteMany();
      await tx.transaction.deleteMany();
      await tx.category.deleteMany();
      await tx.wallet.deleteMany();

      // 2. Masukkan kembali dari parent ke child dengan UUID asli
      if (wallets.length > 0) {
        await tx.wallet.createMany({
          data: wallets.map((w: Record<string, unknown>) => ({
            id: String(w.id),
            name: String(w.name),
            type: String(w.type),
            balance: new Prisma.Decimal(String(w.balance ?? "0")),
            notifKeywords:
              w.notifKeywords !== null && w.notifKeywords !== undefined
                ? String(w.notifKeywords)
                : null,
            includeInTotal: Boolean(w.includeInTotal ?? true),
            isArchived: Boolean(w.isArchived ?? false),
            createdAt: w.createdAt ? new Date(String(w.createdAt)) : new Date(),
            updatedAt: w.updatedAt ? new Date(String(w.updatedAt)) : new Date(),
          })),
        });
      }

      if (categories.length > 0) {
        await tx.category.createMany({
          data: categories.map((c: Record<string, unknown>) => ({
            id: String(c.id),
            name: String(c.name),
            type: String(c.type),
            icon: String(c.icon ?? "wallet"),
            color: String(c.color ?? "#0F5C44"),
            monthlyBudget:
              c.monthlyBudget !== null && c.monthlyBudget !== undefined
                ? new Prisma.Decimal(String(c.monthlyBudget))
                : null,
            isArchived: Boolean(c.isArchived ?? false),
            createdAt: c.createdAt ? new Date(String(c.createdAt)) : new Date(),
          })),
        });
      }

      if (transactions.length > 0) {
        await tx.transaction.createMany({
          data: transactions.map((t: Record<string, unknown>) => ({
            id: String(t.id),
            walletId: String(t.walletId),
            targetWalletId: t.targetWalletId ? String(t.targetWalletId) : null,
            categoryId:
              t.categoryId && categoryIds.has(String(t.categoryId))
                ? String(t.categoryId)
                : null,
            type: String(t.type),
            amount: new Prisma.Decimal(String(t.amount ?? "0")),
            adminFee: new Prisma.Decimal(String(t.adminFee ?? "0")),
            title: String(t.title),
            notes: t.notes ? String(t.notes) : null,
            itemsJson: t.itemsJson ? String(t.itemsJson) : null,
            source: String(t.source ?? "manual"),
            status: String(t.status ?? "confirmed"),
            rawText: t.rawText ? String(t.rawText) : null,
            idempotencyHash: t.idempotencyHash
              ? String(t.idempotencyHash)
              : null,
            transactionDate: t.transactionDate
              ? new Date(String(t.transactionDate))
              : new Date(),
            createdAt: t.createdAt ? new Date(String(t.createdAt)) : new Date(),
            updatedAt: t.updatedAt ? new Date(String(t.updatedAt)) : new Date(),
          })),
        });
      }

      if (recurring.length > 0) {
        await tx.recurringTransaction.createMany({
          data: recurring.map((r: Record<string, unknown>) => ({
            id: String(r.id),
            walletId: String(r.walletId),
            categoryId:
              r.categoryId && categoryIds.has(String(r.categoryId))
                ? String(r.categoryId)
                : null,
            type: String(r.type),
            amount: new Prisma.Decimal(String(r.amount ?? "0")),
            title: String(r.title),
            frequency: String(r.frequency),
            nextRunDate: r.nextRunDate
              ? new Date(String(r.nextRunDate))
              : new Date(),
            lastProcessedKey: r.lastProcessedKey
              ? String(r.lastProcessedKey)
              : null,
            isActive: Boolean(r.isActive ?? true),
            createdAt: r.createdAt ? new Date(String(r.createdAt)) : new Date(),
            updatedAt: r.updatedAt ? new Date(String(r.updatedAt)) : new Date(),
          })),
        });
      }

      if (debts.length > 0) {
        await tx.debtRecord.createMany({
          data: debts.map((d: Record<string, unknown>) => ({
            id: String(d.id),
            personName: String(d.personName),
            type: String(d.type),
            totalAmount: new Prisma.Decimal(String(d.totalAmount ?? "0")),
            paidAmount: new Prisma.Decimal(String(d.paidAmount ?? "0")),
            dueDate: d.dueDate ? new Date(String(d.dueDate)) : null,
            notes: d.notes ? String(d.notes) : null,
            status: String(d.status ?? "unpaid"),
            createdAt: d.createdAt ? new Date(String(d.createdAt)) : new Date(),
            updatedAt: d.updatedAt ? new Date(String(d.updatedAt)) : new Date(),
          })),
        });
      }

      if (debtPayments.length > 0) {
        await tx.debtPayment.createMany({
          data: debtPayments.map((p: Record<string, unknown>) => ({
            id: String(p.id),
            debtId: String(p.debtId),
            transactionId: p.transactionId ? String(p.transactionId) : null,
            amount: new Prisma.Decimal(String(p.amount ?? "0")),
            paymentDate: p.paymentDate
              ? new Date(String(p.paymentDate))
              : new Date(),
            notes: p.notes ? String(p.notes) : null,
            createdAt: p.createdAt ? new Date(String(p.createdAt)) : new Date(),
          })),
        });
      }

      if (goals.length > 0) {
        await tx.savingsGoal.createMany({
          data: goals.map((g: Record<string, unknown>) => ({
            id: String(g.id),
            walletId:
              g.walletId && walletIds.has(String(g.walletId))
                ? String(g.walletId)
                : null,
            name: String(g.name),
            targetAmount: new Prisma.Decimal(String(g.targetAmount ?? "0")),
            currentAmount: new Prisma.Decimal(String(g.currentAmount ?? "0")),
            deadline: g.deadline ? new Date(String(g.deadline)) : null,
            icon: String(g.icon ?? "target"),
            color: String(g.color ?? "#0F5C44"),
            createdAt: g.createdAt ? new Date(String(g.createdAt)) : new Date(),
            updatedAt: g.updatedAt ? new Date(String(g.updatedAt)) : new Date(),
          })),
        });
      }
    });

    return NextResponse.json({
      restored: true,
      counts: {
        wallets: wallets.length,
        categories: categories.length,
        transactions: transactions.length,
        debts: debts.length,
        debtPayments: debtPayments.length,
        recurring: recurring.length,
        goals: goals.length,
      },
      message: "Seluruh data backup berhasil dipulihkan tanpa merusak relasi ID.",
    });
  } catch (error) {
    console.error("POST /api/backup error:", error);
    return NextResponse.json(
      { error: "Gagal memulihkan data backup JSON. Data lama tetap aman." },
      { status: 500 }
    );
  }
}
