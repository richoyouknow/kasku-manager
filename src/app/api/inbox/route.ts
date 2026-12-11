import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  serializeTransaction,
  TRANSACTION_INCLUDE,
} from "@/lib/transaction-query";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const countOnly = searchParams.get("countOnly") === "true";

    if (countOnly) {
      const count = await prisma.transaction.count({
        where: { status: "needs_review" },
      });
      return NextResponse.json({ count });
    }

    const rows = await prisma.transaction.findMany({
      where: { status: "needs_review" },
      orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
      include: TRANSACTION_INCLUDE,
    });

    return NextResponse.json({
      count: rows.length,
      transactions: rows.map((row) => ({
        ...serializeTransaction(row),
        rawText: row.rawText,
      })),
    });
  } catch (error) {
    console.error("GET /api/inbox error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil daftar inbox review." },
      { status: 500 }
    );
  }
}
