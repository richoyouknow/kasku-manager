import { NextResponse } from "next/server";
import { setAiMasterEnabled } from "@/lib/ai-router";

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    if (typeof body?.masterEnabled !== "boolean") {
      return NextResponse.json(
        { error: "Nilai masterEnabled harus berupa boolean." },
        { status: 400 }
      );
    }

    const enabled = await setAiMasterEnabled(body.masterEnabled);

    return NextResponse.json({
      masterEnabled: enabled,
      message: enabled
        ? "Sakelar utama AI diaktifkan."
        : "Seluruh fitur AI dimatikan.",
    });
  } catch (error) {
    console.error("PATCH /api/ai/settings error:", error);
    return NextResponse.json(
      { error: "Gagal mengubah sakelar utama AI." },
      { status: 500 }
    );
  }
}
