import { NextResponse } from "next/server";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  verifyAccessPin,
} from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const pin = typeof body?.pin === "string" ? body.pin : "";

    if (!pin.trim()) {
      return NextResponse.json(
        { error: "Masukkan PIN akses terlebih dahulu." },
        { status: 400 }
      );
    }

    if (!process.env.APP_ACCESS_PIN) {
      return NextResponse.json(
        { error: "APP_ACCESS_PIN belum dikonfigurasi di server." },
        { status: 500 }
      );
    }

    if (!verifyAccessPin(pin)) {
      return NextResponse.json(
        { error: "PIN akses tidak cocok. Silakan periksa kembali." },
        { status: 401 }
      );
    }

    const token = await createSessionToken();
    const response = NextResponse.json({ ok: true });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: SESSION_MAX_AGE_SECONDS,
      path: "/",
    });

    return response;
  } catch {
    return NextResponse.json(
      { error: "Permintaan login tidak valid." },
      { status: 400 }
    );
  }
}
