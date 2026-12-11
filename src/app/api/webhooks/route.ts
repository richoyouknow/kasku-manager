import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const [logs, grouped] = await Promise.all([
      prisma.webhookLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      prisma.webhookLog.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
    ]);

    const counts: Record<string, number> = {
      parsed: 0,
      ignored: 0,
      duplicate: 0,
      error: 0,
    };
    for (const g of grouped) {
      counts[g.status] = g._count._all;
    }

    return NextResponse.json({
      hasWebhookSecret: Boolean(process.env.WEBHOOK_SECRET?.trim()),
      counts,
      logs: logs.map((l) => ({
        id: l.id,
        appName: l.appName,
        title: l.title,
        rawText: l.rawText,
        status: l.status,
        parsedInfo: l.parsedInfo,
        createdAt: l.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("GET /api/webhooks error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil riwayat log webhook." },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const deleted = await prisma.webhookLog.deleteMany();
    return NextResponse.json({
      deletedCount: deleted.count,
      message: `${deleted.count} catatan log webhook telah dibersihkan.`,
    });
  } catch (error) {
    console.error("DELETE /api/webhooks error:", error);
    return NextResponse.json(
      { error: "Gagal membersihkan log webhook." },
      { status: 500 }
    );
  }
}
