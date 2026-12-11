import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CategoryDTO, CategoryType } from "@/lib/types";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type");
    const includeArchived = searchParams.get("includeArchived") !== "false";

    const categories = await prisma.category.findMany({
      where: {
        ...(type && (type === "income" || type === "expense") ? { type } : {}),
        ...(includeArchived ? {} : { isArchived: false }),
      },
      orderBy: [{ isArchived: "asc" }, { type: "asc" }, { name: "asc" }],
      include: {
        _count: {
          select: {
            transactions: true,
          },
        },
      },
    });

    const data: CategoryDTO[] = categories.map((c) => ({
      id: c.id,
      name: c.name,
      type: c.type as CategoryType,
      icon: c.icon,
      color: c.color,
      monthlyBudget: c.monthlyBudget ? Number(c.monthlyBudget) : null,
      isArchived: c.isArchived,
      transactionCount: c._count.transactions,
      createdAt: c.createdAt.toISOString(),
    }));

    return NextResponse.json({ categories: data });
  } catch (error) {
    console.error("GET /api/categories error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil daftar kategori." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const type = typeof body?.type === "string" ? body.type.trim() : "";
    const icon =
      typeof body?.icon === "string" && body.icon.trim()
        ? body.icon.trim()
        : "wallet";
    const color =
      typeof body?.color === "string" && /^#[0-9a-fA-F]{6}$/.test(body.color.trim())
        ? body.color.trim()
        : "#0F5C44";

    if (!name) {
      return NextResponse.json(
        { error: "Nama kategori wajib diisi." },
        { status: 400 }
      );
    }

    if (type !== "income" && type !== "expense") {
      return NextResponse.json(
        { error: "Jenis kategori harus income atau expense." },
        { status: 400 }
      );
    }

    const duplicate = await prisma.category.findFirst({
      where: { name, type },
    });
    if (duplicate) {
      return NextResponse.json(
        { error: "Kategori dengan nama dan jenis yang sama sudah ada." },
        { status: 409 }
      );
    }

    const created = await prisma.category.create({
      data: { name, type, icon, color },
      include: {
        _count: { select: { transactions: true } },
      },
    });

    return NextResponse.json(
      {
        category: {
          id: created.id,
          name: created.name,
          type: created.type as CategoryType,
          icon: created.icon,
          color: created.color,
          monthlyBudget: created.monthlyBudget
            ? Number(created.monthlyBudget)
            : null,
          isArchived: created.isArchived,
          transactionCount: created._count.transactions,
          createdAt: created.createdAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/categories error:", error);
    return NextResponse.json(
      { error: "Gagal menambahkan kategori baru." },
      { status: 500 }
    );
  }
}
