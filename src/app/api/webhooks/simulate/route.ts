import { NextResponse } from "next/server";
import { processNotificationWebhook } from "@/lib/webhook-processor";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const dryRun = Boolean(body?.dryRun);

    const outcome = await processNotificationWebhook(
      {
        appName: typeof body?.appName === "string" ? body.appName : null,
        packageName:
          typeof body?.packageName === "string" ? body.packageName : null,
        title: typeof body?.title === "string" ? body.title : null,
        text: typeof body?.text === "string" ? body.text : null,
        rawText: typeof body?.rawText === "string" ? body.rawText : null,
        timestamp: body?.timestamp ?? new Date(),
      },
      { dryRun }
    );

    return NextResponse.json(outcome, { status: 200 });
  } catch (error) {
    console.error("POST /api/webhooks/simulate error:", error);
    return NextResponse.json(
      { error: "Gagal menjalankan simulasi notifikasi." },
      { status: 400 }
    );
  }
}
