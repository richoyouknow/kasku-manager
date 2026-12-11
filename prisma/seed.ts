import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const INITIAL_WALLETS = [
  {
    name: "Tunai",
    type: "cash",
    balance: 0,
    notifKeywords: null,
    includeInTotal: true,
  },
  {
    name: "BCA",
    type: "bank",
    balance: 0,
    notifKeywords: JSON.stringify(["BCA", "m-BCA", "myBCA", "KlikBCA"]),
    includeInTotal: true,
  },
  {
    name: "GoPay",
    type: "ewallet",
    balance: 0,
    notifKeywords: JSON.stringify(["GoPay", "Gojek"]),
    includeInTotal: true,
  },
  {
    name: "SeaBank",
    type: "bank",
    balance: 0,
    notifKeywords: JSON.stringify(["SeaBank", "Seabank"]),
    includeInTotal: true,
  },
];

const INITIAL_CATEGORIES = [
  // Pengeluaran (expense)
  { name: "Makan & Minum", type: "expense", icon: "utensils", color: "#B83B2E" },
  { name: "Transportasi", type: "expense", icon: "car", color: "#1D5B8C" },
  { name: "Belanja Harian", type: "expense", icon: "shopping-bag", color: "#9A6312" },
  { name: "Tagihan & Utilitas", type: "expense", icon: "receipt", color: "#5B4B8A" },
  { name: "Pulsa & Internet", type: "expense", icon: "smartphone", color: "#1E6B7B" },
  { name: "Kesehatan", type: "expense", icon: "heart-pulse", color: "#A63A50" },
  { name: "Hiburan", type: "expense", icon: "film", color: "#7A4E9D" },
  { name: "Pendidikan", type: "expense", icon: "graduation-cap", color: "#2E5A88" },
  { name: "Zakat & Donasi", type: "expense", icon: "hand-heart", color: "#0F5C44" },
  { name: "Biaya Admin", type: "expense", icon: "landmark", color: "#5A6562" },
  { name: "Penyesuaian Saldo", type: "expense", icon: "scale", color: "#4E5A56" },
  { name: "Lainnya", type: "expense", icon: "ellipsis", color: "#5A6562" },

  // Pemasukan (income)
  { name: "Gaji", type: "income", icon: "briefcase", color: "#0F5C44" },
  { name: "Bonus & THR", type: "income", icon: "gift", color: "#1B6B4F" },
  { name: "Freelance & Usaha", type: "income", icon: "laptop", color: "#1E6B7B" },
  { name: "Investasi & Bunga", type: "income", icon: "trending-up", color: "#1D5B8C" },
  { name: "Cashback & Hadiah", type: "income", icon: "tag", color: "#9A6312" },
  { name: "Penyesuaian Saldo", type: "income", icon: "scale", color: "#4E5A56" },
  { name: "Pemasukan Lainnya", type: "income", icon: "plus-circle", color: "#5A6562" },
];

async function main() {
  let walletsCreated = 0;
  for (const w of INITIAL_WALLETS) {
    const existing = await prisma.wallet.findFirst({
      where: { name: w.name },
    });
    if (!existing) {
      await prisma.wallet.create({ data: w });
      walletsCreated += 1;
    }
  }

  let categoriesCreated = 0;
  for (const c of INITIAL_CATEGORIES) {
    const existing = await prisma.category.findFirst({
      where: { name: c.name, type: c.type },
    });
    if (!existing) {
      await prisma.category.create({ data: c });
      categoriesCreated += 1;
    }
  }

  console.log(
    `Seed selesai: ${walletsCreated} dompet baru, ${categoriesCreated} kategori baru ditambahkan.`
  );
}

main()
  .catch((error) => {
    console.error("Gagal menjalankan seed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
