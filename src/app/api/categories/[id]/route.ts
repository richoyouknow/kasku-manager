import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = await prisma.category.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Kategori tidak ditemukan." },
        { status: 404 }
      );
    }

    const body = await request.json();
    const updateData: {
      name?: string;
      icon?: string;
      color?: string;
      isArchived?: boolean;
    } = {};

    if (typeof body?.name === "string") {
      const trimmed = body.name.trim();
      if (!trimmed) {
        return NextResponse.json(
          { error: "Nama kategori tidak boleh kosong." },
          { status: 400 }
        );
      }
      updateData.name = trimmed;
    }

    if (typeof body?.icon === "string" && body.icon.trim()) {
      updateData.icon = body.icon.trim();
    }

    if (
      typeof body?.color === "string" &&
      /^#[0-9a-fA-F]{6}$/.test(body.color.trim())
    ) {
      updateData.color = body.color.trim();
    }

    if (typeof body?.isArchived === "boolean") {
      updateData.isArchived = body.isArchived;
    }

    const updated = await prisma.category.update({
      where: { id },
      data: updateData,
      include: {
        _count: { select: { transactions: true } },
      },
    });

    return NextResponse.json({
      category: {
        id: updated.id,
        name: updated.name,
        type: updated.type,
        icon: updated.icon,
        color: updated.color,
        monthlyBudget: updated.monthlyBudget
          ? Number(updated.monthlyBudget)
          : null,
        isArchived: updated.isArchived,
        transactionCount: updated._count.transactions,
        createdAt: updated.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("PATCH /api/categories/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui kategori." },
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
    const category = await prisma.category.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            transactions: true,
            recurringTransactions: true,
          },
        },
      },
    });

    if (!category) {
      return NextResponse.json(
        { error: "Kategori tidak ditemukan." },
        { status: 404 }
      );
    }

    const hasHistory =
      category._count.transactions + category._count.recurringTransactions > 0;

    if (hasHistory) {
      await prisma.category.update({
        where: { id },
        data: { isArchived: true },
      });
      return NextResponse.json({
        archived: true,
        message:
          "Kategori sudah dipakai pada transaksi sehingga diarsipkan agar riwayat tetap utuh.",
      });
    }

    await prisma.category.delete({ where: { id } });
    return NextResponse.json({
      deleted: true,
      message: "Kategori berhasil dihapus permanen.",
    });
  } catch (error) {
    console.error("DELETE /api/categories/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus kategori." },
      { status: 500 }
    );
  }
}
