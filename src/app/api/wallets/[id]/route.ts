import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseNotifKeywords, WalletType } from "@/lib/types";

const VALID_WALLET_TYPES: WalletType[] = ["cash", "bank", "ewallet", "credit"];

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = await prisma.wallet.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Dompet tidak ditemukan." },
        { status: 404 }
      );
    }

    const body = await request.json();
    const updateData: {
      name?: string;
      type?: string;
      includeInTotal?: boolean;
      isArchived?: boolean;
      notifKeywords?: string | null;
    } = {};

    if (typeof body?.name === "string") {
      const trimmed = body.name.trim();
      if (!trimmed) {
        return NextResponse.json(
          { error: "Nama dompet tidak boleh kosong." },
          { status: 400 }
        );
      }
      updateData.name = trimmed;
    }

    if (typeof body?.type === "string") {
      if (!VALID_WALLET_TYPES.includes(body.type as WalletType)) {
        return NextResponse.json(
          { error: "Jenis dompet tidak valid." },
          { status: 400 }
        );
      }
      updateData.type = body.type;
    }

    if (typeof body?.includeInTotal === "boolean") {
      updateData.includeInTotal = body.includeInTotal;
    }

    if (typeof body?.isArchived === "boolean") {
      updateData.isArchived = body.isArchived;
    }

    if (body?.notifKeywords !== undefined) {
      if (Array.isArray(body.notifKeywords)) {
        const cleaned = body.notifKeywords
          .map((k: unknown) => String(k).trim())
          .filter(Boolean);
        updateData.notifKeywords =
          cleaned.length > 0 ? JSON.stringify(cleaned) : null;
      } else if (typeof body.notifKeywords === "string") {
        const cleaned = body.notifKeywords
          .split(",")
          .map((k: string) => k.trim())
          .filter(Boolean);
        updateData.notifKeywords =
          cleaned.length > 0 ? JSON.stringify(cleaned) : null;
      } else {
        updateData.notifKeywords = null;
      }
    }

    const updated = await prisma.wallet.update({
      where: { id },
      data: updateData,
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
      wallet: {
        id: updated.id,
        name: updated.name,
        type: updated.type,
        balance: Number(updated.balance),
        notifKeywords: parseNotifKeywords(updated.notifKeywords),
        includeInTotal: updated.includeInTotal,
        isArchived: updated.isArchived,
        transactionCount:
          updated._count.transactions + updated._count.incomingTransfers,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("PATCH /api/wallets/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui dompet." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const wallet = await prisma.wallet.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            transactions: true,
            incomingTransfers: true,
            recurringTransactions: true,
          },
        },
      },
    });

    if (!wallet) {
      return NextResponse.json(
        { error: "Dompet tidak ditemukan." },
        { status: 404 }
      );
    }

    const hasHistory =
      wallet._count.transactions +
        wallet._count.incomingTransfers +
        wallet._count.recurringTransactions >
      0;

    if (hasHistory) {
      await prisma.wallet.update({
        where: { id },
        data: { isArchived: true },
      });
      return NextResponse.json({
        archived: true,
        message:
          "Dompet memiliki riwayat transaksi sehingga diarsipkan agar riwayat tetap utuh.",
      });
    }

    await prisma.wallet.delete({ where: { id } });
    return NextResponse.json({
      deleted: true,
      message: "Dompet berhasil dihapus permanen.",
    });
  } catch (error) {
    console.error("DELETE /api/wallets/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus dompet." },
      { status: 500 }
    );
  }
}
