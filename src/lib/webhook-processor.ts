import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  computeNotifIdempotencyHash,
  NotifInput,
  parseBankNotification,
  ParsedNotifResult,
} from "@/lib/parsers/notif-parser";
import { applyTransactionBalance } from "@/lib/transaction-balance";
import {
  serializeTransaction,
  TRANSACTION_INCLUDE,
} from "@/lib/transaction-query";
import { parseNotifKeywords, TransactionDTO } from "@/lib/types";

export interface ProcessWebhookOutcome {
  status: "parsed" | "ignored" | "duplicate" | "error";
  reason?: string;
  parsed: ParsedNotifResult;
  transaction?: TransactionDTO;
  logId?: string;
  dryRun: boolean;
}

/**
 * Pipeline terpusat untuk memproses notifikasi bank/e-Wallet (dipakai oleh /api/webhook/notif
 * dan /api/webhooks/simulate agar hasil pengujian 100% identik dengan webhook nyata).
 */
export async function processNotificationWebhook(
  input: NotifInput,
  options: { dryRun?: boolean } = {}
): Promise<ProcessWebhookOutcome> {
  const dryRun = Boolean(options.dryRun);

  const [activeWallets, activeCategories] = await Promise.all([
    prisma.wallet.findMany({
      where: { isArchived: false },
      orderBy: { createdAt: "asc" },
    }),
    prisma.category.findMany({
      where: { isArchived: false },
      select: { id: true, name: true, type: true },
    }),
  ]);

  const walletCandidates = activeWallets.map((w) => ({
    id: w.id,
    name: w.name,
    type: w.type,
    notifKeywords: parseNotifKeywords(w.notifKeywords),
  }));

  const parsed = parseBankNotification(input, walletCandidates);

  if (parsed.status === "ignored") {
    let logId: string | undefined;
    if (!dryRun) {
      const log = await prisma.webhookLog.create({
        data: {
          appName: parsed.appLabel,
          title: input.title?.trim() || null,
          rawText: parsed.rawText || "(kosong)",
          status: "ignored",
          parsedInfo: JSON.stringify({ reason: parsed.reason }),
        },
        select: { id: true },
      });
      logId = log.id;
    }

    return {
      status: "ignored",
      reason: parsed.reason,
      parsed,
      logId,
      dryRun,
    };
  }

  if (!parsed.matchedWalletId || !parsed.amount || !parsed.type || !parsed.title || !parsed.idempotencyHash) {
    const reason = !parsed.matchedWalletId
      ? "Tidak ada dompet aktif di database untuk mencatat transaksi."
      : "Hasil parsing notifikasi tidak lengkap.";

    let logId: string | undefined;
    if (!dryRun) {
      const log = await prisma.webhookLog.create({
        data: {
          appName: parsed.appLabel,
          title: input.title?.trim() || null,
          rawText: parsed.rawText,
          status: "error",
          parsedInfo: JSON.stringify({ reason }),
        },
        select: { id: true },
      });
      logId = log.id;
    }

    return {
      status: "error",
      reason,
      parsed,
      logId,
      dryRun,
    };
  }

  const txDate = parsed.transactionDate ?? new Date();
  const prevWindowHash = computeNotifIdempotencyHash({
    appLabel: parsed.appLabel,
    type: parsed.type,
    amount: parsed.amount,
    title: parsed.title,
    timestamp: txDate,
    windowOffset: -1,
  });

  // Cek anti-duplikasi via idempotencyHash (jendela 5 menit saat ini & batas jendela sebelumnya)
  const duplicateTx = await prisma.transaction.findFirst({
    where: {
      OR: [
        { idempotencyHash: parsed.idempotencyHash },
        {
          idempotencyHash: prevWindowHash,
          createdAt: { gte: new Date(Date.now() - 5 * 60 * 1000) },
        },
      ],
    },
    select: { id: true },
  });

  if (duplicateTx) {
    const reason = "Notifikasi duplikat dalam jendela waktu 5 menit ditolak otomatis.";
    let logId: string | undefined;
    if (!dryRun) {
      const log = await prisma.webhookLog.create({
        data: {
          appName: parsed.appLabel,
          title: input.title?.trim() || null,
          rawText: parsed.rawText,
          status: "duplicate",
          parsedInfo: JSON.stringify({
            reason,
            existingTransactionId: duplicateTx.id,
            idempotencyHash: parsed.idempotencyHash,
          }),
        },
        select: { id: true },
      });
      logId = log.id;
    }

    return {
      status: "duplicate",
      reason,
      parsed,
      logId,
      dryRun,
    };
  }

  // Cari kategori saran jika cocok
  const matchedCat = parsed.suggestedCategoryName
    ? activeCategories.find(
        (c) =>
          c.type === parsed.type &&
          c.name.toLowerCase() === parsed.suggestedCategoryName?.toLowerCase()
      )
    : null;

  if (dryRun) {
    return {
      status: "parsed",
      parsed,
      dryRun: true,
    };
  }

  // Simpan transaksi berstatus needs_review + mutasi saldo atomik + WebhookLog
  try {
    const { createdTx, createdLog } = await prisma.$transaction(async (tx) => {
      const amountDecimal = new Prisma.Decimal(parsed.amount!.toFixed(2));
      const record = await tx.transaction.create({
        data: {
          walletId: parsed.matchedWalletId!,
          categoryId: matchedCat?.id ?? null,
          type: parsed.type!,
          amount: amountDecimal,
          adminFee: new Prisma.Decimal(0),
          title: parsed.title!,
          notes: `Otomatis dari notifikasi ${parsed.appLabel}`,
          rawText: parsed.rawText,
          idempotencyHash: parsed.idempotencyHash!,
          source: "notification",
          status: "needs_review",
          transactionDate: txDate,
        },
        include: TRANSACTION_INCLUDE,
      });

      await applyTransactionBalance(tx, {
        type: parsed.type!,
        walletId: parsed.matchedWalletId!,
        targetWalletId: null,
        amount: amountDecimal,
        adminFee: new Prisma.Decimal(0),
      });

      const log = await tx.webhookLog.create({
        data: {
          appName: parsed.appLabel,
          title: input.title?.trim() || null,
          rawText: parsed.rawText,
          status: "parsed",
          parsedInfo: JSON.stringify({
            transactionId: record.id,
            type: parsed.type,
            amount: parsed.amount,
            title: parsed.title,
            walletId: parsed.matchedWalletId,
            walletName: parsed.matchedWalletName,
            walletMatchedByKeyword: parsed.walletMatchedByKeyword,
            suggestedCategory: matchedCat?.name ?? null,
            idempotencyHash: parsed.idempotencyHash,
          }),
        },
        select: { id: true },
      });

      return { createdTx: record, createdLog: log };
    });

    return {
      status: "parsed",
      parsed,
      transaction: serializeTransaction(createdTx),
      logId: createdLog.id,
      dryRun: false,
    };
  } catch (err) {
    // Tangkap race condition unique constraint P2002 pada idempotencyHash sebagai duplicate
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const reason = "Notifikasi duplikat bersamaan ditolak melalui kunci unik idempotencyHash.";
      const log = await prisma.webhookLog.create({
        data: {
          appName: parsed.appLabel,
          title: input.title?.trim() || null,
          rawText: parsed.rawText,
          status: "duplicate",
          parsedInfo: JSON.stringify({
            reason,
            idempotencyHash: parsed.idempotencyHash,
          }),
        },
        select: { id: true },
      });

      return {
        status: "duplicate",
        reason,
        parsed,
        logId: log.id,
        dryRun: false,
      };
    }

    throw err;
  }
}
