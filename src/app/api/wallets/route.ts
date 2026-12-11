import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseNotifKeywords, WalletDTO, WalletType } from "@/lib/types";

const VALID_WALLET_TYPES: WalletType[] = ["cash", "bank", "ewallet", "credit"];

function serializeWallet(
  w: Prisma.WalletGetPayload<{
    include: {
      _count: { select: { transactions: true; incomingTransfers: true } };
    };
  }>
): WalletDTO {
  return {
    id: w.id,
    name: w.name,
    type: w.type as WalletType,
    balance: Number(w.balance),
    notifKeywords: parseNotifKeywords(w.notifKeywords),
    includeInTotal: w.includeInTotal,
    isArchived: w.isArchived,
    transactionCount: w._count.transactions + w._count.incomingTransfers,
    createdAt: w.createdAt.toISOString(),
    updatedAt: w.updatedAt.toISOString(),
  };
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const includeArchived = searchParams.get("includeArchived") !== "false";

    const wallets = await prisma.wallet.findMany({
      where: includeArchived ? undefined : { isArchived: false },
      orderBy: [{ isArchived: "asc" }, { createdAt: "asc" }],
      include: {
        _count: {
          select: {
            transactions: true,
            incomingTransfers: true,
          },
        },
      },
    });

    return NextResponse.json({
      wallets: wallets.map(serializeWallet),
    });
  } catch (error) {
    console.error("GET /api/wallets error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil daftar dompet." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const type = typeof body?.type === "string" ? body.type.trim() : "";
    const balance = Number(body?.balance ?? 0);
    const includeInTotal =
      typeof body?.includeInTotal === "boolean" ? body.includeInTotal : true;

    let notifKeywordsJson: string | null = null;
    if (Array.isArray(body?.notifKeywords)) {
      const cleaned = body.notifKeywords
        .map((k: unknown) => String(k).trim())
        .filter(Boolean);
      notifKeywordsJson = cleaned.length > 0 ? JSON.stringify(cleaned) : null;
    } else if (typeof body?.notifKeywords === "string" && body.notifKeywords.trim()) {
      const cleaned = body.notifKeywords
        .split(",")
        .map((k: string) => k.trim())
        .filter(Boolean);
      notifKeywordsJson = cleaned.length > 0 ? JSON.stringify(cleaned) : null;
    }

    if (!name) {
      return NextResponse.json(
        { error: "Nama dompet wajib diisi." },
        { status: 400 }
      );
    }

    if (!VALID_WALLET_TYPES.includes(type as WalletType)) {
      return NextResponse.json(
        { error: "Jenis dompet harus cash, bank, ewallet, atau credit." },
        { status: 400 }
      );
    }

    if (!Number.isFinite(balance)) {
      return NextResponse.json(
        { error: "Saldo awal tidak valid." },
        { status: 400 }
      );
    }

    const created = await prisma.wallet.create({
      data: {
        name,
        type,
        balance: new Prisma.Decimal(balance.toFixed(2)),
        includeInTotal,
        notifKeywords: notifKeywordsJson,
      },
      include: {
        _count: {
          select: {
            transactions: true,
            incomingTransfers: true,
          },
        },
      },
    });

    return NextResponse.json(
      { wallet: serializeWallet(created) },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/wallets error:", error);
    return NextResponse.json(
      { error: "Gagal menambahkan dompet baru." },
      { status: 500 }
    );
  }
}
