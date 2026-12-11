export interface ParsedReceiptItem {
  name: string;
  amount: number;
  quantity?: number;
}

export interface ParsedReceiptResult {
  merchantName: string;
  totalAmount: number | null;
  matchedTotalLine: string | null;
  confidence: "high" | "medium" | "low";
  date: string | null; // YYYY-MM-DD (WIB)
  time: string | null; // HH:mm (WIB)
  items: ParsedReceiptItem[];
  suggestedCategoryName: string | null;
  rawText: string;
}

const INDONESIAN_MONTHS: Record<string, number> = {
  jan: 1,
  januari: 1,
  january: 1,
  feb: 2,
  februari: 2,
  february: 2,
  mar: 3,
  maret: 3,
  march: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  agu: 8,
  agt: 8,
  agustus: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  des: 12,
  desember: 12,
  dec: 12,
  december: 12,
};

const MERCHANT_SKIP_PATTERNS = [
  /^[-=_*#.:/\\|\s]+$/,
  /\b(npwp|telp|tlp|phone|hp|wa|fax|www\.|http|@)\b/i,
  /\b(jl\.?|jalan|rt\.?\s*\d|rw\.?\s*\d|kec\.?|kel\.?|kab\.?|kota)\b/i,
  /\b(struk|nota|receipt|invoice|bukti\s+pembayaran|salinan|copy)\b/i,
  /\b(kasir|cashier|operator|pos|trx|no\.?\s*transaksi|order\s*id|ref)\b/i,
  /^\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}/,
];

const NON_ITEM_LINE_PATTERNS = [
  /\b(grand\s*total|total\s*bayar|total\s*pembayaran|total\s*belanja|total\s*harga|total\s*tagihan|net\s*total|jumlah\s*bayar|sub\s*total|subtotal|total)\b/i,
  /\b(tunai|cash|kembali|kembalian|change|bayar|dibayar|pembayaran|payment|tendered)\b/i,
  /\b(qris|debit|kredit|credit|gopay|ovo|dana|shopeepay|bca|mandiri|bri|bni|edc|transfer|va|virtual\s*account)\b/i,
  /\b(ppn|pajak|tax|pb1|service\s*charge|biaya\s*layanan|biaya\s*admin|admin\s*fee|ongkir|delivery|diskon|discount|potongan|voucher|promo|hemat|rounding|pembulatan)\b/i,
  /\b(terima\s*kasih|thank\s*you|barang\s*yang\s*sudah|layanan\s*konsumen|call\s*center|npwp|kasir|no\.?\s*struk|tanggal|waktu)\b/i,
];

const CATEGORY_HINTS: Array<{ categoryName: string; keywords: RegExp }> = [
  {
    categoryName: "Makan & Minum",
    keywords:
      /\b(kopi|coffee|cafe|kafe|resto|restoran|warung|warteg|bakso|mie|nasi|ayam|sate|soto|padang|pizza|burger|boba|teh|tea|roti|bakery|starbucks|kenangan|janji\s*jiwa|fore|kfc|mcd|hokben|solaria|mixue|chatime|gacoan|makan|minum)\b/i,
  },
  {
    categoryName: "Belanja Harian",
    keywords:
      /\b(indomaret|alfamart|alfamidi|superindo|hypermart|transmart|lottemart|ranch\s*market|hero|familymart|lawson|circle\s*k|minimarket|swalayan|mart|toko|sabun|detergen|shampo|beras|minyak\s*goreng|tisu|tissue)\b/i,
  },
  {
    categoryName: "Transportasi",
    keywords:
      /\b(spbu|pertamina|shell|bp\s*akr|vivo|pertalite|pertamax|solar|bensin|parkir|parking|tol|toll|grab|gojek|goride|gocar|bluebird|kai|kereta|mrt|lrt|transjakarta|bengkel|oli|servis)\b/i,
  },
  {
    categoryName: "Kesehatan",
    keywords:
      /\b(apotek|apotik|kimia\s*farma|k24|century|guardian|watsons|klinik|rumah\s*sakit|rs\.|dokter|obat|vitamin|paracetamol|lab|prodia)\b/i,
  },
  {
    categoryName: "Pulsa & Internet",
    keywords:
      /\b(telkomsel|indosat|xl\s*axiata|tri|smartfren|by\.?u|indihome|biznet|first\s*media|myrepublic|pulsa|kuota|paket\s*data|token\s*listrik)\b/i,
  },
  {
    categoryName: "Tagihan & Utilitas",
    keywords:
      /\b(pln|pdam|listrik|tagihan\s*air|bpjs|pbb|gas\s*pgn|iuran)\b/i,
  },
  {
    categoryName: "Hiburan",
    keywords:
      /\b(xxi|cgv|cinepolis|bioskop|cinema|tiket|karaoke|timezone|game|steam|netflix|spotify)\b/i,
  },
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function normalizeOcrDigits(token: string): string {
  // Perbaiki kesalahan OCR umum pada angka di dalam token nominal
  return token
    .replace(/[Oo]/g, "0")
    .replace(/[Il|]/g, "1")
    .replace(/[Ss]/g, "5")
    .replace(/[Bb]/g, "8");
}

/**
 * Mengurai string nominal Rupiah dari teks struk Indonesia.
 * Menangani format "Rp 45.000", "45.000", "45,000", "45.000,00", "125.500.00", dll.
 */
export function parseIndonesianAmount(raw: string): number | null {
  let cleaned = raw.trim();
  if (!cleaned) return null;

  // Hapus prefix mata uang
  cleaned = cleaned.replace(/^(rp\.?|idr)\s*/i, "");
  // Hapus suffix koma-strip ",-" atau "/-"
  cleaned = cleaned.replace(/[,./]-$/, "");
  cleaned = normalizeOcrDigits(cleaned);
  cleaned = cleaned.replace(/\s+/g, "");

  // Tolak jika masih mengandung huruf selain angka dan pemisah
  if (!/^[\d.,]+$/.test(cleaned)) return null;

  // Format desimal 2 digit di belakang (misal 45.000,00 atau 45,000.00 atau 45000.00)
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(cleaned)) {
    const [intPart, decPart] = cleaned.split(",");
    const val = Number(`${intPart.replace(/\./g, "")}.${decPart ?? "0"}`);
    return Number.isFinite(val) ? Math.round(val) : null;
  }

  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(cleaned)) {
    const [intPart, decPart] = cleaned.split(".");
    const val = Number(`${intPart.replace(/,/g, "")}.${decPart ?? "0"}`);
    return Number.isFinite(val) ? Math.round(val) : null;
  }

  // Format polos dengan desimal ",00" atau ".00"
  if (/^\d+[.,]\d{2}$/.test(cleaned)) {
    const val = Number(cleaned.replace(",", "."));
    return Number.isFinite(val) ? Math.round(val) : null;
  }

  // Format pemisah ribuan tidak standar (misal "45.000" atau "1.250.000")
  if (/^\d+(\.\d{3})+$/.test(cleaned) || /^\d+(,\d{3})+$/.test(cleaned)) {
    const val = Number(cleaned.replace(/[.,]/g, ""));
    return Number.isFinite(val) ? val : null;
  }

  // Angka bulat murni (minimal 3 digit, maksimal 9 digit agar tidak mengambil no telepon / barcode)
  if (/^\d{3,9}$/.test(cleaned)) {
    const val = Number(cleaned);
    return Number.isFinite(val) ? val : null;
  }

  return null;
}

/**
 * Mengambil seluruh kandidat nominal Rupiah yang masuk akal dari satu baris teks.
 */
function extractAmountsFromLine(line: string): number[] {
  // Hindari mengambil angka dari pola tanggal / jam / nomor panjang
  const sanitized = line
    .replace(/\b\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}\b/g, " ")
    .replace(/\b\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}\b/g, " ")
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, " ");

  const regex =
    /(?:(?:rp\.?|idr)\s*)?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?|\d{3,8}(?:[.,]\d{2})?)(?:,-)?/gi;

  const amounts: number[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(sanitized)) !== null) {
    const parsed = parseIndonesianAmount(match[0]);
    if (parsed !== null && parsed >= 100 && parsed <= 500_000_000) {
      amounts.push(parsed);
    }
  }
  return amounts;
}

function extractDateAndTime(text: string): {
  date: string | null;
  time: string | null;
} {
  let foundDate: string | null = null;
  let foundTime: string | null = null;

  // 1. Cari waktu HH:mm (atau HH:mm:ss)
  const timeMatch = /\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\b/.exec(text);
  if (timeMatch) {
    foundTime = `${pad2(Number(timeMatch[1]))}:${pad2(Number(timeMatch[2]))}`;
  }

  // 2. Format YYYY-MM-DD atau YYYY/MM/DD
  const isoMatch = /\b(20\d{2})[\/\-](0?[1-9]|1[0-2])[\/\-](0?[1-9]|[12]\d|3[01])\b/.exec(
    text
  );
  if (isoMatch) {
    foundDate = `${isoMatch[1]}-${pad2(Number(isoMatch[2]))}-${pad2(Number(isoMatch[3]))}`;
    return { date: foundDate, time: foundTime };
  }

  // 3. Format Indonesia DD/MM/YYYY, DD-MM-YYYY, DD.MM.YY
  const dmyMatch =
    /\b(0?[1-9]|[12]\d|3[01])[\/\-.](0?[1-9]|1[0-2])[\/\-.]((?:20)?\d{2})\b/.exec(
      text
    );
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    let year = Number(dmyMatch[3]);
    if (year < 100) year += 2000;
    if (year >= 2020 && year <= 2035) {
      foundDate = `${year}-${pad2(month)}-${pad2(day)}`;
      return { date: foundDate, time: foundTime };
    }
  }

  // 4. Format teks bulan Indonesia/Inggris: "09 Des 2026" atau "9 Desember 2026"
  const monthNamesRegex = new RegExp(
    `\\b(0?[1-9]|[12]\\d|3[01])\\s+(${Object.keys(INDONESIAN_MONTHS).join("|")})\\.?\\s+((?:20)?\\d{2})\\b`,
    "i"
  );
  const textDateMatch = monthNamesRegex.exec(text);
  if (textDateMatch) {
    const day = Number(textDateMatch[1]);
    const monthKey = textDateMatch[2].toLowerCase();
    const month = INDONESIAN_MONTHS[monthKey];
    let year = Number(textDateMatch[3]);
    if (year < 100) year += 2000;
    if (month && year >= 2020 && year <= 2035) {
      foundDate = `${year}-${pad2(month)}-${pad2(day)}`;
    }
  }

  return { date: foundDate, time: foundTime };
}

function extractMerchantName(lines: string[]): string {
  const topLines = lines.slice(0, 7);

  for (const rawLine of topLines) {
    const line = rawLine
      .replace(/[^\w\s&'.\-()/]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (line.length < 3 || line.length > 48) continue;
    if (MERCHANT_SKIP_PATTERNS.some((p) => p.test(line))) continue;
    // Hindari baris yang isinya mayoritas angka
    const letters = (line.match(/[a-zA-Z]/g) || []).length;
    if (letters < 3) continue;

    return line;
  }

  return "Belanja Nota";
}

function extractItems(lines: string[]): ParsedReceiptItem[] {
  const items: ParsedReceiptItem[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line || line.length < 4) continue;
    if (NON_ITEM_LINE_PATTERNS.some((p) => p.test(line))) continue;
    if (MERCHANT_SKIP_PATTERNS.some((p) => p.test(line))) continue;

    // Pola 1: Nama item dan nominal di baris yang sama, misal "KOPI SUSU 22.000" atau "INDOMILK 2x 6.500 13.000"
    const trailingAmountMatch =
      /^(.*?)\s+(?:(?:rp\.?|idr)\s*)?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?|\d{3,7}(?:[.,]\d{2})?)(?:,-)?\s*$/i.exec(
        line
      );

    if (trailingAmountMatch) {
      let rawName = trailingAmountMatch[1].trim();
      const amount = parseIndonesianAmount(trailingAmountMatch[2]);
      if (amount === null || amount < 500 || amount > 50_000_000) continue;

      let qty: number | undefined;
      // Tangkap pola "2 x 6.500" atau "2x 6500" di akhir nama
      const qtyUnitMatch = /^(.*?)\s+(\d{1,2})\s*[xX*]\s*(?:rp\.?\s*)?[\d.,]+\s*$/.exec(
        rawName
      );
      if (qtyUnitMatch) {
        rawName = qtyUnitMatch[1].trim();
        qty = Number(qtyUnitMatch[2]);
      } else {
        // Tangkap pola prefix qty "2x KOPI SUSU" atau "2 KOPI SUSU"
        const prefixQtyMatch = /^(\d{1,2})\s*[xX]\s+(.+)$/.exec(rawName);
        if (prefixQtyMatch) {
          qty = Number(prefixQtyMatch[1]);
          rawName = prefixQtyMatch[2].trim();
        }
      }

      rawName = rawName.replace(/^[-•*\d.)\s]+/, "").trim();
      const letterCount = (rawName.match(/[a-zA-Z]/g) || []).length;
      if (letterCount < 2 || rawName.length < 2) continue;
      if (/^(rp\.?|idr)$/i.test(rawName)) continue;
      if (NON_ITEM_LINE_PATTERNS.some((p) => p.test(rawName))) continue;

      items.push({
        name: rawName.slice(0, 60),
        amount,
        ...(qty && qty > 1 ? { quantity: qty } : {}),
      });
      continue;
    }

    // Pola 2 (khas struk Indomaret/Alfamart):
    // Baris 1: "AQUA AIR MINERAL 600ML"
    // Baris 2: "  2 x 4.500          9.000"
    if (i + 1 < lines.length) {
      const nextLine = lines[i + 1].trim();
      const multiLineQty =
        /^(\d{1,2})\s*[xX*@]\s*(?:rp\.?\s*)?[\d.,]+\s+(?:rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d{3,7})$/i.exec(
          nextLine
        );
      if (multiLineQty) {
        const cleanName = line.replace(/^[-•*\s]+/, "").trim();
        const qty = Number(multiLineQty[1]);
        const amount = parseIndonesianAmount(multiLineQty[2]);
        const letterCount = (cleanName.match(/[a-zA-Z]/g) || []).length;
        if (
          letterCount >= 3 &&
          amount !== null &&
          amount >= 500 &&
          !NON_ITEM_LINE_PATTERNS.some((p) => p.test(cleanName))
        ) {
          items.push({
            name: cleanName.slice(0, 60),
            amount,
            ...(qty > 1 ? { quantity: qty } : {}),
          });
          i += 1; // Lewati baris qty yang sudah dipakai
        }
      }
    }
  }

  return items;
}

function detectTotalAmount(
  lines: string[],
  items: ParsedReceiptItem[]
): {
  totalAmount: number | null;
  matchedTotalLine: string | null;
  confidence: "high" | "medium" | "low";
} {
  type Candidate = {
    priority: number;
    amount: number;
    line: string;
    lineIndex: number;
  };

  const candidates: Candidate[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;

    // Abaikan baris kembalian / uang diterima tunai yang lebih besar dari total
    if (/\b(kembali|kembalian|change)\b/i.test(line)) continue;

    let priority = 0;
    if (
      /\b(grand\s*total|total\s*bayar|total\s*pembayaran|total\s*tagihan|jumlah\s*bayar|net\s*total|total\s*belanja|total\s*harga)\b/i.test(
        line
      )
    ) {
      priority = 100;
    } else if (/\b(qris|non\s*tunai|gopay|ovo|dana|shopeepay|debit|kredit)\b/i.test(line)) {
      priority = 85;
    } else if (
      /\btotal\b/i.test(line) &&
      !/\b(sub\s*total|subtotal|total\s*item|total\s*qty|total\s*diskon|total\s*hemat)\b/i.test(
        line
      )
    ) {
      priority = 80;
    } else if (/\b(sub\s*total|subtotal)\b/i.test(line)) {
      priority = 50;
    }

    if (priority === 0) continue;

    let amounts = extractAmountsFromLine(line);
    // Kadang nominal total berada di baris tepat setelah label "TOTAL BAYAR"
    if (amounts.length === 0 && i + 1 < lines.length) {
      amounts = extractAmountsFromLine(lines[i + 1]);
    }

    if (amounts.length > 0) {
      const picked = amounts[amounts.length - 1];
      candidates.push({
        priority,
        amount: picked,
        line,
        lineIndex: i,
      });
    }
  }

  if (candidates.length > 0) {
    // Pilih prioritas tertinggi; jika seri, pilih baris yang lebih bawah di struk
    candidates.sort(
      (a, b) => b.priority - a.priority || b.lineIndex - a.lineIndex
    );
    const best = candidates[0];
    return {
      totalAmount: best.amount,
      matchedTotalLine: best.line,
      confidence: best.priority >= 80 ? "high" : "medium",
    };
  }

  // Fallback 1: jumlahkan item yang berhasil diekstrak
  if (items.length > 0) {
    const sum = items.reduce((acc, it) => acc + it.amount, 0);
    return {
      totalAmount: sum,
      matchedTotalLine: `Penjumlahan ${items.length} item`,
      confidence: "medium",
    };
  }

  // Fallback 2: ambil nominal terbesar yang masuk akal di luar baris kembalian/tunai
  let maxAmount = 0;
  let maxLine: string | null = null;
  for (const line of lines) {
    if (/\b(kembali|kembalian|change|tunai|cash|telp|npwp)\b/i.test(line)) {
      continue;
    }
    const amounts = extractAmountsFromLine(line);
    for (const a of amounts) {
      if (a > maxAmount) {
        maxAmount = a;
        maxLine = line;
      }
    }
  }

  if (maxAmount > 0) {
    return {
      totalAmount: maxAmount,
      matchedTotalLine: maxLine,
      confidence: "low",
    };
  }

  return {
    totalAmount: null,
    matchedTotalLine: null,
    confidence: "low",
  };
}

function suggestCategoryName(
  merchantName: string,
  fullText: string
): string | null {
  for (const hint of CATEGORY_HINTS) {
    if (hint.keywords.test(merchantName)) {
      return hint.categoryName;
    }
  }
  for (const hint of CATEGORY_HINTS) {
    if (hint.keywords.test(fullText)) {
      return hint.categoryName;
    }
  }
  return null;
}

/**
 * Parser struk belanja Indonesia (Indomaret, Alfamart, resto, kafe, QRIS, SPBU, dll.).
 */
export function parseIndonesianReceipt(rawText: string): ParsedReceiptResult {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  const lines = normalized
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const merchantName = extractMerchantName(lines);
  const { date, time } = extractDateAndTime(normalized);
  const items = extractItems(lines);
  const { totalAmount, matchedTotalLine, confidence } = detectTotalAmount(
    lines,
    items
  );
  const suggestedCategoryName = suggestCategoryName(merchantName, normalized);

  return {
    merchantName,
    totalAmount,
    matchedTotalLine,
    confidence,
    date,
    time,
    items,
    suggestedCategoryName,
    rawText: normalized,
  };
}
