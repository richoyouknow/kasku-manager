export function formatRupiah(value: number | string | null | undefined): string {
  const num = typeof value === "string" ? Number(value) : Number(value ?? 0);
  if (!Number.isFinite(num)) return "Rp0";

  const isNegative = num < 0;
  const abs = Math.abs(num);
  const formatted = new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(abs));

  return `${isNegative ? "-" : ""}Rp${formatted}`;
}

export function formatSignedRupiah(
  value: number | string,
  type: "income" | "expense" | "transfer"
): string {
  const formatted = formatRupiah(Math.abs(Number(value)));
  if (type === "income") return `+${formatted}`;
  if (type === "expense") return `-${formatted}`;
  return formatted;
}

export function parseCurrencyInput(raw: string): number {
  const cleaned = raw.replace(/[^\d.,-]/g, "").replace(/\./g, "").replace(",", ".");
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

export const WALLET_TYPE_LABELS: Record<string, string> = {
  cash: "Tunai",
  bank: "Rekening Bank",
  ewallet: "E-Wallet",
  credit: "Kartu Kredit / PayLater",
};

export const TRANSACTION_TYPE_LABELS: Record<string, string> = {
  income: "Pemasukan",
  expense: "Pengeluaran",
  transfer: "Transfer",
};

export const TRANSACTION_SOURCE_LABELS: Record<string, string> = {
  manual: "Manual",
  receipt_scan: "Scan Nota",
  notification: "Notifikasi",
  recurring: "Rutin",
};
