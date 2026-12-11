import { NextResponse } from "next/server";
import { executeDueRecurringTransactions } from "@/lib/recurring-engine";

export async function POST(request: Request) {
  try {
    let onlyId: string | undefined;
    try {
      const body = await request.json();
      if (typeof body?.id === "string" && body.id.trim()) {
        onlyId = body.id.trim();
      }
    } catch {
      // Body kosong diizinkan untuk memproses semua jadwal jatuh tempo
    }

    const result = await executeDueRecurringTransactions({ onlyId });

    return NextResponse.json({
      processedCount: result.processedCount,
      createdTransactionIds: result.createdTransactionIds,
      message:
        result.processedCount > 0
          ? `${result.processedCount} transaksi berulang berhasil dicatat secara atomik.`
          : "Tidak ada jadwal jatuh tempo yang perlu diproses saat ini.",
    });
  } catch (error) {
    console.error("POST /api/recurring/process error:", error);
    return NextResponse.json(
      { error: "Gagal memproses jadwal transaksi berulang." },
      { status: 500 }
    );
  }
}
