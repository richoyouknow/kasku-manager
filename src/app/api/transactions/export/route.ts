import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  formatDateInputWIB,
  formatTimeInputWIB,
} from "@/lib/date";
import {
  TRANSACTION_SOURCE_LABELS,
  TRANSACTION_TYPE_LABELS,
} from "@/lib/format";
import {
  buildTransactionWhere,
  serializeTransaction,
  TRANSACTION_INCLUDE,
} from "@/lib/transaction-query";

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  // Lindungi dari CSV formula injection di Excel
  const safe = /^[=+\-@\t\r]/.test(raw) && !/^-?\d+(\.\d+)?$/.test(raw)
    ? `'${raw}`
    : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const where = buildTransactionWhere(searchParams);

    const rows = await prisma.transaction.findMany({
      where,
      orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
      include: TRANSACTION_INCLUDE,
    });

    const headers = [
      "Tanggal (WIB)",
      "Waktu (WIB)",
      "Jenis",
      "Judul",
      "Kategori",
      "Dompet Asal",
      "Dompet Tujuan",
      "Nominal (IDR)",
      "Biaya Admin (IDR)",
      "Rincian Item",
      "Sumber",
      "Catatan",
    ];

    const lines = [headers.map(escapeCsvCell).join(",")];

    for (const row of rows) {
      const tx = serializeTransaction(row);
      const splitSummary = tx.items
        .map((it) => {
          const catPart = it.categoryName ? ` [${it.categoryName}]` : "";
          return `${it.name}${catPart}: ${Math.round(it.amount)}`;
        })
        .join(" | ");

      const line = [
        formatDateInputWIB(tx.transactionDate),
        formatTimeInputWIB(tx.transactionDate),
        TRANSACTION_TYPE_LABELS[tx.type] ?? tx.type,
        tx.title,
        tx.type === "transfer"
          ? "Transfer Antar Dompet"
          : tx.categoryName ?? (tx.items.length > 0 ? "Split Kategori" : "Tanpa Kategori"),
        tx.walletName,
        tx.targetWalletName ?? "",
        tx.amount.toFixed(2),
        tx.adminFee.toFixed(2),
        splitSummary,
        TRANSACTION_SOURCE_LABELS[tx.source] ?? tx.source,
        tx.notes ?? "",
      ];

      lines.push(line.map(escapeCsvCell).join(","));
    }

    const csvContent = "\uFEFF" + lines.join("\r\n");
    const todayWib = formatDateInputWIB();
    const filename = `transaksi-kasku-${todayWib}.csv`;

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("GET /api/transactions/export error:", error);
    return NextResponse.json(
      { error: "Gagal mengekspor data transaksi ke CSV." },
      { status: 500 }
    );
  }
}
