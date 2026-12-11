import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const reqUrl = new URL(req.url);
  const proto =
    req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    reqUrl.protocol.replace(":", "") ||
    "https";
  const host =
    req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    req.headers.get("host")?.split(",")[0]?.trim() ||
    reqUrl.host;

  const origin = `${proto}://${host}`;
  const webhookSecret = process.env.WEBHOOK_SECRET?.trim() || "";

  return NextResponse.json(
    {
      endpointUrl: `${origin}/api/webhook/notif`,
      webhookSecret,
      configured: Boolean(webhookSecret),
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
