import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { processNotificationWebhook } from "@/lib/webhook-processor";

function verifyBearerSecret(authHeader: string | null): boolean {
  const expectedSecret = process.env.WEBHOOK_SECRET?.trim();
  if (!expectedSecret || !authHeader) return false;

  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return false;

  const provided = match[1].trim();
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expectedSecret, "utf8");
  if (a.length !== b.length) return false;

  return crypto.timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  try {
    if (!process.env.WEBHOOK_SECRET?.trim()) {
      return NextResponse.json(
        { error: "WEBHOOK_SECRET belum dikonfigurasi di server." },
        { status: 500 }
      );
    }

    const authHeader = request.headers.get("authorization");
    if (!verifyBearerSecret(authHeader)) {
      return NextResponse.json(
        { error: "Unauthorized: Authorization Bearer token tidak valid." },
        { status: 401 }
      );
    }

    const body = await request.json();

    const outcome = await processNotificationWebhook(
      {
        appName: typeof body?.appName === "string" ? body.appName : null,
        packageName:
          typeof body?.packageName === "string" ? body.packageName : null,
        title: typeof body?.title === "string" ? body.title : null,
        text: typeof body?.text === "string" ? body.text : null,
        rawText: typeof body?.rawText === "string" ? body.rawText : null,
        timestamp: body?.timestamp ?? null,
      },
      { dryRun: false }
    );

    if (outcome.status === "parsed") {
      return NextResponse.json(
        {
          status: "parsed",
          logId: outcome.logId,
          transaction: outcome.transaction,
        },
        { status: 201 }
      );
    }

    if (outcome.status === "ignored" || outcome.status === "duplicate") {
      return NextResponse.json(
        {
          status: outcome.status,
          reason: outcome.reason,
          logId: outcome.logId,
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      {
        status: "error",
        error: outcome.reason || "Gagal memproses notifikasi.",
        logId: outcome.logId,
      },
      { status: 422 }
    );
  } catch (error) {
    console.error("POST /api/webhook/notif error:", error);
    return NextResponse.json(
      { error: "Payload webhook tidak valid atau terjadi kesalahan server." },
      { status: 400 }
    );
  }
}
