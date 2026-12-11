import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  AiChatMessage,
  extractJsonFromAiText,
  runAiWithFallback,
} from "@/lib/ai-router";
import {
  formatDisplayDateWIB,
  getMonthRangeWIB,
  shiftMonthKeyWIB,
} from "@/lib/date";
import { formatRupiah } from "@/lib/format";
import { parseSplitItems } from "@/lib/types";

async function handleCleanReceipt(body: Record<string, unknown>) {
  const rawText = typeof body?.rawText === "string" ? body.rawText.trim() : "";
  const currentMerchant =
    typeof body?.currentMerchant === "string" ? body.currentMerchant.trim() : "";
  const currentItems = Array.isArray(body?.currentItems)
    ? body.currentItems
    : [];

  if (!rawText && !currentMerchant && currentItems.length === 0) {
    return NextResponse.json(
      { error: "Data teks nota kosong untuk dirapikan." },
      { status: 400 }
    );
  }

  const expenseCategories = await prisma.category.findMany({
    where: { type: "expense", isArchived: false },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  const categoryListText = expenseCategories
    .map((c) => `- ${c.id}: ${c.name}`)
    .join("\n");

  const systemPrompt = [
    "Anda adalah asisten perapi data struk belanja Indonesia.",
    "Tugas Anda HANYA merapikan singkatan nama merchant dan nama item dari hasil OCR agar mudah dibaca, serta memilih satu kategori paling cocok dari daftar kategori pengguna.",
    "ATURAN KETAT:",
    "1. Jangan mengarang item baru dan jangan mengubah angka harga yang sudah jelas pada struk.",
    "2. Balas HANYA dengan objek JSON valid berformat:",
    '{"merchantName":"string","suggestedCategoryId":"string|null","items":[{"name":"string","amount":number,"categoryId":"string|null"}]}',
    "Daftar kategori pengeluaran tersedia:",
    categoryListText || "(Tidak ada kategori)",
  ].join("\n");

  const userPrompt = JSON.stringify({
    currentMerchant,
    currentItems,
    rawOcrText: rawText.slice(0, 3000),
  });

  const aiResult = await runAiWithFallback({
    systemPrompt,
    messages: [{ role: "user", content: userPrompt }],
    temperature: 0.1,
    maxTokens: 900,
    jsonMode: true,
  });

  if (!aiResult.ok || !aiResult.text) {
    return NextResponse.json(
      {
        error: aiResult.error || "AI gagal merapikan hasil nota.",
        disabled: aiResult.disabled ?? false,
        attempts: aiResult.attempts,
      },
      { status: aiResult.disabled ? 403 : 502 }
    );
  }

  const parsed = extractJsonFromAiText<{
    merchantName?: string;
    suggestedCategoryId?: string | null;
    items?: Array<{ name?: string; amount?: number; categoryId?: string | null }>;
  }>(aiResult.text);

  if (!parsed) {
    return NextResponse.json(
      {
        error: "Format JSON dari model AI tidak dapat diurai.",
        usedProvider: aiResult.usedProvider,
        attempts: aiResult.attempts,
      },
      { status: 502 }
    );
  }

  const validCatMap = new Map(expenseCategories.map((c) => [c.id, c.name]));
  const resolvedCatId =
    parsed.suggestedCategoryId && validCatMap.has(parsed.suggestedCategoryId)
      ? parsed.suggestedCategoryId
      : null;

  const cleanedItems = Array.isArray(parsed.items)
    ? parsed.items
        .map((it) => {
          const amt = Number(it?.amount);
          const nm = typeof it?.name === "string" ? it.name.trim() : "";
          const cid =
            typeof it?.categoryId === "string" && validCatMap.has(it.categoryId)
              ? it.categoryId
              : resolvedCatId;
          if (!nm || !Number.isFinite(amt) || amt <= 0) return null;
          return { name: nm.slice(0, 80), amount: Math.round(amt), categoryId: cid };
        })
        .filter(Boolean)
    : [];

  return NextResponse.json({
    cleaned: {
      merchantName:
        typeof parsed.merchantName === "string" && parsed.merchantName.trim()
          ? parsed.merchantName.trim().slice(0, 80)
          : currentMerchant,
      suggestedCategoryId: resolvedCatId,
      suggestedCategoryName: resolvedCatId ? validCatMap.get(resolvedCatId) ?? null : null,
      items: cleanedItems,
    },
    usedProvider: aiResult.usedProvider,
    latencyMs: aiResult.latencyMs,
    attempts: aiResult.attempts,
  });
}

async function handleSuggestCategory(body: Record<string, unknown>) {
  const transactionId =
    typeof body?.transactionId === "string" ? body.transactionId.trim() : "";

  let title = typeof body?.title === "string" ? body.title.trim() : "";
  let rawText = typeof body?.rawText === "string" ? body.rawText.trim() : "";
  let txType: "income" | "expense" =
    body?.type === "income" ? "income" : "expense";
  let amount = Number(body?.amount ?? 0);

  if (transactionId) {
    const tx = await prisma.transaction.findUnique({
      where: { id: transactionId },
      select: { title: true, rawText: true, type: true, amount: true },
    });
    if (!tx) {
      return NextResponse.json(
        { error: "Transaksi tidak ditemukan." },
        { status: 404 }
      );
    }
    title = tx.title;
    rawText = tx.rawText ?? "";
    txType = tx.type === "income" ? "income" : "expense";
    amount = Number(tx.amount);
  }

  const categories = await prisma.category.findMany({
    where: { type: txType, isArchived: false },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  if (categories.length === 0) {
    return NextResponse.json(
      { error: "Belum ada kategori aktif untuk jenis transaksi ini." },
      { status: 400 }
    );
  }

  const systemPrompt = [
    "Anda memilih satu kategori keuangan pribadi Indonesia yang paling tepat untuk sebuah notifikasi transaksi bank/e-Wallet.",
    'Balas HANYA dengan JSON valid: {"categoryId":"string","reason":"alasan singkat 1 kalimat bahasa Indonesia"}',
    "Daftar kategori valid (pilih salah satu categoryId yang persis ada di daftar):",
    categories.map((c) => `- ${c.id}: ${c.name}`).join("\n"),
  ].join("\n");

  const userPrompt = JSON.stringify({
    type: txType,
    title,
    amount,
    rawNotificationText: rawText.slice(0, 1000),
  });

  const aiResult = await runAiWithFallback({
    systemPrompt,
    messages: [{ role: "user", content: userPrompt }],
    temperature: 0.1,
    maxTokens: 250,
    jsonMode: true,
  });

  if (!aiResult.ok || !aiResult.text) {
    return NextResponse.json(
      {
        error: aiResult.error || "AI gagal menyarankan kategori.",
        disabled: aiResult.disabled ?? false,
        attempts: aiResult.attempts,
      },
      { status: aiResult.disabled ? 403 : 502 }
    );
  }

  const parsed = extractJsonFromAiText<{
    categoryId?: string;
    reason?: string;
  }>(aiResult.text);

  const matched = parsed?.categoryId
    ? categories.find((c) => c.id === parsed.categoryId)
    : null;

  if (!matched) {
    return NextResponse.json(
      {
        error: "Model AI tidak mengembalikan categoryId yang cocok.",
        usedProvider: aiResult.usedProvider,
        attempts: aiResult.attempts,
      },
      { status: 502 }
    );
  }

  return NextResponse.json({
    suggestion: {
      categoryId: matched.id,
      categoryName: matched.name,
      reason:
        typeof parsed?.reason === "string" && parsed.reason.trim()
          ? parsed.reason.trim().slice(0, 200)
          : `Dipilih otomatis berdasarkan keterangan "${title}".`,
    },
    usedProvider: aiResult.usedProvider,
    latencyMs: aiResult.latencyMs,
    attempts: aiResult.attempts,
  });
}

async function buildFinancialContextSummary(monthParam?: string): Promise<{
  monthKey: string;
  monthLabel: string;
  summaryText: string;
}> {
  const currentRange = getMonthRangeWIB(monthParam);
  const prevKey = shiftMonthKeyWIB(currentRange.monthKey, -1);
  const prevRange = getMonthRangeWIB(prevKey);

  const [
    wallets,
    categories,
    currentTxs,
    prevTxs,
    debts,
    goals,
    recentTxs,
  ] = await Promise.all([
    prisma.wallet.findMany({ where: { isArchived: false } }),
    prisma.category.findMany({ where: { isArchived: false } }),
    prisma.transaction.findMany({
      where: {
        transactionDate: { gte: currentRange.start, lte: currentRange.end },
      },
      select: {
        type: true,
        amount: true,
        adminFee: true,
        categoryId: true,
        itemsJson: true,
      },
    }),
    prisma.transaction.findMany({
      where: {
        transactionDate: { gte: prevRange.start, lte: prevRange.end },
      },
      select: { type: true, amount: true, adminFee: true },
    }),
    prisma.debtRecord.findMany({
      where: { status: { not: "paid" } },
      select: { personName: true, type: true, totalAmount: true, paidAmount: true },
    }),
    prisma.savingsGoal.findMany({
      select: { name: true, targetAmount: true, currentAmount: true, walletId: true },
    }),
    prisma.transaction.findMany({
      take: 15,
      orderBy: [{ transactionDate: "desc" }],
      include: {
        wallet: { select: { name: true } },
        category: { select: { name: true } },
      },
    }),
  ]);

  const catMap = new Map(categories.map((c) => [c.id, c]));

  const totalBalance = wallets
    .filter((w) => w.includeInTotal)
    .reduce((sum, w) => sum + Number(w.balance), 0);
  const walletIncludedIds = new Set(
    wallets.filter((w) => w.includeInTotal).map((w) => w.id)
  );
  const allocatedBalance = goals.reduce((sum, g) => {
    if (!g.walletId || walletIncludedIds.has(g.walletId)) {
      return sum + Number(g.currentAmount);
    }
    return sum;
  }, 0);
  const freeBalance = totalBalance - allocatedBalance;

  let curIncome = 0;
  let curExpense = 0;
  const catSpend = new Map<string, number>();

  for (const tx of currentTxs) {
    const amt = Number(tx.amount);
    const fee = Number(tx.adminFee);
    if (tx.type === "income") {
      curIncome += amt;
    } else if (tx.type === "expense") {
      curExpense += amt;
      const split = parseSplitItems(tx.itemsJson);
      if (split.length > 0) {
        for (const it of split) {
          const cid = it.categoryId || tx.categoryId || "uncat";
          catSpend.set(cid, (catSpend.get(cid) ?? 0) + it.amount);
        }
      } else {
        const cid = tx.categoryId || "uncat";
        catSpend.set(cid, (catSpend.get(cid) ?? 0) + amt);
      }
    } else if (tx.type === "transfer" && fee > 0) {
      curExpense += fee;
    }
  }

  let prevIncome = 0;
  let prevExpense = 0;
  for (const tx of prevTxs) {
    const amt = Number(tx.amount);
    const fee = Number(tx.adminFee);
    if (tx.type === "income") prevIncome += amt;
    else if (tx.type === "expense") prevExpense += amt;
    else if (tx.type === "transfer" && fee > 0) prevExpense += fee;
  }

  const topCategories = Array.from(catSpend.entries())
    .map(([cid, spent]) => ({
      name: cid === "uncat" ? "Tanpa Kategori" : catMap.get(cid)?.name ?? "Lainnya",
      spent,
      budget: cid === "uncat" ? null : catMap.get(cid)?.monthlyBudget ? Number(catMap.get(cid)?.monthlyBudget) : null,
    }))
    .sort((a, b) => b.spent - a.spent)
    .slice(0, 8);

  const budgetAlerts = categories
    .filter((c) => c.type === "expense" && c.monthlyBudget)
    .map((c) => {
      const budget = Number(c.monthlyBudget);
      const spent = catSpend.get(c.id) ?? 0;
      const pct = budget > 0 ? Math.round((spent / budget) * 100) : 0;
      return { name: c.name, spent, budget, pct };
    })
    .filter((b) => b.pct >= 80);

  const openPayable = debts
    .filter((d) => d.type === "payable")
    .reduce((s, d) => s + Math.max(0, Number(d.totalAmount) - Number(d.paidAmount)), 0);
  const openReceivable = debts
    .filter((d) => d.type === "receivable")
    .reduce((s, d) => s + Math.max(0, Number(d.totalAmount) - Number(d.paidAmount)), 0);

  const lines = [
    `RINGKASAN DATA KEUANGAN PENGGUNA (Periode ${currentRange.label}, Zona Waktu WIB):`,
    `- Total Saldo Dihitung: ${formatRupiah(totalBalance)} | Dialokasikan ke Target: ${formatRupiah(allocatedBalance)} | Saldo Bebas Pakai: ${formatRupiah(freeBalance)}`,
    `- Dompet aktif: ${wallets.map((w) => `${w.name}=${formatRupiah(Number(w.balance))}${w.includeInTotal ? "" : " (di luar total)"}`).join(", ") || "Belum ada"}`,
    `- ${currentRange.label}: Pemasukan ${formatRupiah(curIncome)}, Pengeluaran ${formatRupiah(curExpense)}, Arus Kas Bersih ${formatRupiah(curIncome - curExpense)} (${currentTxs.length} transaksi)`,
    `- Bulan lalu (${prevRange.label}): Pemasukan ${formatRupiah(prevIncome)}, Pengeluaran ${formatRupiah(prevExpense)}`,
    `- Pengeluaran per kategori (${currentRange.label}): ${topCategories.map((c) => `${c.name}: ${formatRupiah(c.spent)}${c.budget ? ` (batas ${formatRupiah(c.budget)})` : ""}`).join("; ") || "Belum ada pengeluaran"}`,
    `- Peringatan anggaran (>=80%): ${budgetAlerts.map((b) => `${b.name} ${b.pct}% (${formatRupiah(b.spent)}/${formatRupiah(b.budget)})`).join("; ") || "Tidak ada"}`,
    `- Hutang belum lunas: ${formatRupiah(openPayable)} | Piutang belum lunas: ${formatRupiah(openReceivable)}`,
    `- Target tabungan: ${goals.map((g) => `${g.name} ${formatRupiah(Number(g.currentAmount))}/${formatRupiah(Number(g.targetAmount))}`).join("; ") || "Belum ada"}`,
    `- 15 Transaksi terakhir: ${recentTxs.map((t) => `[${formatDisplayDateWIB(t.transactionDate)}] ${t.type} ${formatRupiah(Number(t.amount))} "${t.title}" (${t.category?.name ?? "-"}, ${t.wallet.name})`).join(" | ") || "Belum ada"}`,
  ];

  return {
    monthKey: currentRange.monthKey,
    monthLabel: currentRange.label,
    summaryText: lines.join("\n"),
  };
}

async function handleChatAnalysis(body: Record<string, unknown>) {
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  const monthParam = typeof body?.month === "string" ? body.month.trim() : undefined;
  const rawHistory = Array.isArray(body?.history) ? body.history : [];

  if (!message) {
    return NextResponse.json(
      { error: "Pertanyaan tidak boleh kosong." },
      { status: 400 }
    );
  }

  const context = await buildFinancialContextSummary(monthParam);

  const history: AiChatMessage[] = rawHistory
    .slice(-8)
    .map((m: Record<string, unknown>) => ({
      role: m?.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: typeof m?.content === "string" ? m.content.slice(0, 1500) : "",
    }))
    .filter((m) => m.content.trim().length > 0);

  const systemPrompt = [
    "Anda adalah asisten analisis keuangan pribadi di aplikasi KasKu untuk pengguna Indonesia.",
    "Jawab dalam bahasa Indonesia yang ringkas, jelas, praktis, dan tanpa karakter em dash.",
    "Gunakan HANYA angka nyata dari ringkasan data database di bawah ini. Jika data belum tersedia atau Rp0, sampaikan dengan jujur tanpa mengarang angka.",
    "",
    context.summaryText,
  ].join("\n");

  const aiResult = await runAiWithFallback({
    systemPrompt,
    messages: [...history, { role: "user", content: message }],
    temperature: 0.3,
    maxTokens: 900,
    jsonMode: false,
  });

  if (!aiResult.ok || !aiResult.text) {
    return NextResponse.json(
      {
        error: aiResult.error || "Asisten AI gagal merespons.",
        disabled: aiResult.disabled ?? false,
        attempts: aiResult.attempts,
      },
      { status: aiResult.disabled ? 403 : 502 }
    );
  }

  return NextResponse.json({
    reply: aiResult.text,
    contextMonth: context.monthLabel,
    usedProvider: aiResult.usedProvider,
    latencyMs: aiResult.latencyMs,
    attempts: aiResult.attempts,
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const task = typeof body?.task === "string" ? body.task.trim() : "";

    if (task === "clean_receipt") {
      return handleCleanReceipt(body);
    }

    if (task === "suggest_category") {
      return handleSuggestCategory(body);
    }

    if (task === "chat_analysis") {
      return handleChatAnalysis(body);
    }

    return NextResponse.json(
      {
        error:
          "Task tidak dikenali. Gunakan clean_receipt, suggest_category, atau chat_analysis.",
      },
      { status: 400 }
    );
  } catch (error) {
    console.error("POST /api/ai/process error:", error);
    return NextResponse.json(
      { error: "Gagal memproses permintaan AI." },
      { status: 500 }
    );
  }
}
