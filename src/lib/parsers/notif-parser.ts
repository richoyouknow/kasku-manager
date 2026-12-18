import crypto from "node:crypto";

export interface NotifInput {
  appName?: string | null;
  packageName?: string | null;
  title?: string | null;
  text?: string | null;
  rawText?: string | null;
  timestamp?: number | string | Date | null;
}

export interface WalletKeywordCandidate {
  id: string;
  name: string;
  type: string;
  notifKeywords: string[];
}

export interface ParsedNotifResult {
  status: "parsed" | "ignored";
  reason?: string;
  appLabel: string;
  type?: "income" | "expense";
  amount?: number;
  title?: string;
  suggestedCategoryName?: string | null;
  matchedWalletId?: string | null;
  matchedWalletName?: string | null;
  walletMatchedByKeyword?: boolean;
  idempotencyHash?: string;
  transactionDate?: Date;
  rawText: string;
}

export const BANK_PACKAGE_LABELS: Record<string, string> = {
  "com.bca": "BCA",
  "com.bca.mybca": "BCA",
  "com.bca.mybca.omni.android": "BCA",
  "com.bcadigital.blu": "blu BCA",
  "id.bmri.livin": "Mandiri",
  "com.bankmandiri.mandirionline": "Mandiri",
  "id.co.bri.brimo": "BRI",
  "src.com.bni": "BNI",
  "id.bni.wondr": "BNI",
  "id.co.bankbkemobile.digitalbank": "SeaBank",
  "com.gojek.app": "GoPay",
  "com.gojek.gopay": "GoPay",
  "com.gojek.gopaymerchant": "GoPay",
  "ovo.id": "OVO",
  "id.dana": "DANA",
  "com.shopee.id": "ShopeePay",
  "com.shopeepay.id": "ShopeePay",
  "com.shopee.pay.id": "ShopeePay",
  "com.airpay.id": "ShopeePay",
  "com.jago.digitalBanking": "Bank Jago",
  "com.bsm.activity2": "BSI",
  "id.co.bankbsi.byond": "BSI",
  "com.btpn.dc": "Jenius",
  "com.bnc.finance": "Bank Neo",
  "id.co.cimbniaga.mobile.android": "CIMB Niaga",
  "id.flip": "Flip",
  "net.myinfosys.PermataMobileX": "Permata",
  "com.ocbc.mobile": "OCBC",
};

const EWALLET_APPS = new Set(["GoPay", "OVO", "DANA", "ShopeePay"]);

const PROMO_HARD_REJECT_PATTERNS = [
  /\bcek\s+proteksi\b/i,
  /\bproteksi\b[^.!?\n]{0,60}\bs\/?d\.?\s*(?:rp|idr)?\s*\d/i,
  /\bmulai(?:\s+dari)?\s+(?:rp\.?|idr)\s*\d+(?:[.,]\d+)?(?:\s*\?!|[^\d]|$)/i,
  /\b(?:terima\s*:\s*voucher|voucher\s+xtra|ambil\s*(?:&|dan)\s*pakai\s+voucher|beli\s+\d+\s+gratis\s+\d+)\b/i,
  /\b(?:yuk,?\s*cek|cek\s+(?:caranya\s+)?di\s+sini|cek\s+di\s+aplikasi|cek\s+sekarang)\b/i,
  /\b(?:ajukan\s+lagi|pinjaman\s+instant|pinjam\s+bpkb|daftar\s+qris|gratis\s+admin)\b/i,
];

const PROMO_ONLY_PATTERNS = [
  /\b(otp|kode\s+verifikasi|kode\s+rahasia|jangan\s+bagikan\s+kode|pin\s+transaksi)\b/i,
  /\b(diskon\s+(?:\d+%|hingga|s\/?d|sampai)|cashback\s+(?:\d+%|hingga|s\/?d|sampai)|hemat\s+(?:hingga|s\/?d|sampai)|limit\s+(?:hingga|s\/?d|sampai))\b/i,
  /\b(klaim\s+(?:voucher|sekarang|promo|saldo)|pakai\s+kode\s+promo|gratis\s+ongkir|menangkan\s+hadiah|undian|flash\s+sale|serbu\s+(?:promo|rabu)|cicilan\s+0%)\b/i,
  /\b(dapatkan\s+(?:cashback|bonus|voucher|diskon|hadiah))\b/i,
];

const COMPLETED_TX_MARKERS =
  /\b(berhasil|sukses|selesai|diterima|dibayar|dibayarkan|terdebit|didebit|dikreditkan|dikredit|telah\s+(?:berhasil|membayar|menerima|dikirim|terkirim)|baru\s+(?:melakukan|menerima)|berhasil\s+(?:bayar|kirim|transfer|top\s*up)|kamu\s+(?:berhasil|menerima|terima|bayar|mengirim|kirim|dapat|mendapat)|isi\s+saldo|transaksi\s+(?:qris|berhasil|sebesar|masuk|keluar|debit|kredit)|transfer\s+(?:dari|ke|kepada|senilai|sebesar|masuk|keluar|diterima)|pembayaran|pembelian|top\s*up\s+(?:berhasil|sukses|masuk)|dana\s+(?:masuk|keluar)|uang\s+(?:masuk|keluar)|tarik\s+tunai|bertambah|berkurang)\b/i;

const INCOME_PATTERNS = [
  /\b(dana\s+masuk|uang\s+masuk|saldo\s+masuk|transfer\s+masuk|transfer\s+diterima|transaksi\s+masuk|transaksi\s+kredit|kredit\s+sebesar|dikreditkan|dikredit|mutasi\s+kredit)\b/i,
  /\b(anda\s+menerima|baru\s+menerima|kamu\s+(?:berhasil\s+)?(?:menerima|terima|dapat|mendapat)|menerima\s+(?:transfer|dana|uang|pembayaran|saldo|cashback)|telah\s+diterima|berhasil\s+diterima)\b/i,
  /\b(transfer\s+dari|kiriman\s+dari|masuk\s+dari|masuk\s+ke\s+rekening|masuk\s+ke\s+saldo)\b/i,
  /\b(bunga\s+tabungan|refund\s+berhasil|pengembalian\s+dana|pencairan\s+dana|dana\s+kaget|bertambah)\b/i,
  /(?:^|[\s(])\+\s*(?:rp\.?|idr)\b/i,
];

const EXPENSE_PATTERNS = [
  /\b(pembayaran|pembayaran\s+qris|berhasil\s+(?:dibayar|bayar)|dibayar\s+ke|dibayarkan|telah\s+membayar|kamu\s+(?:bayar|mengirim|kirim)|bayar\s+(?:ke|di|qris|tagihan)|transaksi\s+qris|qris\s+(?:ke|di|untuk))\b/i,
  /\b(melakukan\s+transfer|transfer\s+(?:(?:senilai|sebesar|nominal)\s*(?:(?:rp\.?|idr)\s*)?[\d.,]+\s+)?(?:kepada|ke)|kamu\s+berhasil\s+transfer|transfer\s+keluar|dana\s+keluar|uang\s+keluar|transaksi\s+keluar|transaksi\s+debit|terdebit|didebit|debit\s+sebesar|mutasi\s+debit)\b/i,
  /\b(kirim\s+(?:uang|dana)\s+(?:ke|kepada)|berhasil\s+(?:mengirim|kirim)|berhasil\s+dikirim|pembelian|belanja\s+di|tarik\s+tunai|biaya\s+admin|autodebet|auto\s*debit|berkurang)\b/i,
  /(?:^|[\s(])-\s*(?:rp\.?|idr)\b/i,
];

/**
 * Hapus nominal setelah frasa "Saldo akhir", "Sisa saldo", "Saldo tersedia", dll.
 * agar parser hanya menangkap nominal transaksi utama.
 */
export function stripBalanceClauses(text: string): string {
  return text.replace(
    /\b(?:saldo\s+akhir|sisa\s+saldo|saldo\s+tersedia|saldo\s+efektif|saldo\s+sekarang|saldo\s+anda|ending\s+balance|available\s+balance|remaining\s+balance)\b(?:\s*[:=])?\s*(?:(?:(?:rp\.?|idr)\s*)?\d+(?:[.,]\d+)*(?:,-)?|[^\n;]*?)(?=\s*\.(?:\s|$)|[;\n]|$)/gi,
    " "
  );
}

function parseIndonesianNumber(rawNum: string): number | null {
  let parsed: number | null = null;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(rawNum)) {
    const [intPart, decPart] = rawNum.split(",");
    parsed = Number(`${intPart.replace(/\./g, "")}.${decPart ?? "0"}`);
  } else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(rawNum)) {
    const [intPart, decPart] = rawNum.split(".");
    parsed = Number(`${intPart.replace(/,/g, "")}.${decPart ?? "0"}`);
  } else if (/^\d+[.,]\d{1,2}$/.test(rawNum)) {
    parsed = Number(rawNum.replace(",", "."));
  } else if (/^\d+$/.test(rawNum)) {
    parsed = Number(rawNum);
  }

  if (parsed !== null && Number.isFinite(parsed) && parsed > 0 && parsed <= 1_000_000_000) {
    return Math.round(parsed);
  }
  return null;
}

/**
 * Mengurai nominal Rupiah eksplisit (Rp / IDR) atau nominal kontekstual bank Indonesia
 * seperti "sebesar 6.000" atau "senilai 16.000".
 */
export function extractRupiahAmount(text: string): number | null {
  const explicitRegex =
    /\b(?:rp\.?|idr)\s*(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?:,-)?/gi;

  let match: RegExpExecArray | null;
  while ((match = explicitRegex.exec(text)) !== null) {
    const prefixWindow = text.slice(Math.max(0, match.index - 20), match.index);
    const suffixWindow = text.slice(match.index + match[0].length, match.index + match[0].length + 10);

    // Abaikan angka batas promo ("s.d. Rp3,5JT", "s/d Rp100Rb", "mulai dari Rp1")
    if (/(?:s\.?d\.?|s\/d|hingga|sampai|mulai(?:\s+dari)?)\s*$/i.test(prefixWindow)) {
      continue;
    }
    if (/^\s*(?:rb|ribu|jt|juta|k|m)\b/i.test(suffixWindow)) {
      continue;
    }

    const parsed = parseIndonesianNumber(match[1].trim());
    if (parsed !== null) {
      return parsed;
    }
  }

  const contextualRegex =
    /\b(?:sebesar|senilai|nominal|sejumlah)\s+(?:(?:rp\.?|idr)\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d{3,9}(?:,\d{1,2})?)(?=\s|$|[.,;!?\-)])(?!\s*(?:%|persen|rb|ribu|jt|juta|coin|koin|poin|point))/gi;

  while ((match = contextualRegex.exec(text)) !== null) {
    const parsed = parseIndonesianNumber(match[1].trim());
    if (parsed !== null && parsed >= 100) {
      return parsed;
    }
  }

  return null;
}

function resolveAppLabel(input: NotifInput, combinedText: string): string {
  if (input.packageName && BANK_PACKAGE_LABELS[input.packageName]) {
    return BANK_PACKAGE_LABELS[input.packageName];
  }
  if (input.appName?.trim()) {
    return input.appName.trim();
  }

  const detectRules: Array<[RegExp, string]> = [
    [/\b(blu\s*bca|bcadigital)\b/i, "blu BCA"],
    [/\b(mybca|m-?bca|bca)\b/i, "BCA"],
    [/\b(livin|mandiri)\b/i, "Mandiri"],
    [/\b(brimo|bri)\b/i, "BRI"],
    [/\b(wondr|bni)\b/i, "BNI"],
    [/\b(seabank)\b/i, "SeaBank"],
    [/\b(gopay|gojek)\b/i, "GoPay"],
    [/\b(ovo)\b/i, "OVO"],
    [/\b(dana)\b/i, "DANA"],
    [/\b(shopeepay|shopee)\b/i, "ShopeePay"],
    [/\b(bank\s+jago|jago)\b/i, "Bank Jago"],
    [/\b(bsi|byond|bank\s+syariah\s+indonesia)\b/i, "BSI"],
    [/\b(jenius|btpn)\b/i, "Jenius"],
    [/\b(bank\s+neo|neobank|bnc)\b/i, "Bank Neo"],
    [/\b(cimb\s*niaga|octo\s*mobile|cimb)\b/i, "CIMB Niaga"],
    [/\b(flip)\b/i, "Flip"],
    [/\b(permata(?:mobile|x)?)\b/i, "Permata"],
    [/\b(ocbc|one\s+mobile)\b/i, "OCBC"],
  ];

  for (const [pattern, label] of detectRules) {
    if (pattern.test(combinedText)) return label;
  }

  return "Notifikasi Bank";
}

function detectDirection(
  cleanedText: string,
  appLabel: string
): "income" | "expense" {
  const isIncome = INCOME_PATTERNS.some((p) => p.test(cleanedText));
  const isExpense = EXPENSE_PATTERNS.some((p) => p.test(cleanedText));

  if (isIncome && !isExpense) return "income";
  if (isExpense && !isIncome) return "expense";

  // Kasus khusus: Top Up / Isi Saldo
  if (/\b(top\s*up|isi\s+saldo)\b/i.test(cleanedText)) {
    // Jika notifikasi datang dari aplikasi e-Wallet (GoPay/OVO/DANA/ShopeePay) dan tidak ada kata "ke/keluar"
    if (EWALLET_APPS.has(appLabel) && !/\b(bayar|ke\s+merchant|pembayaran)\b/i.test(cleanedText)) {
      return "income";
    }
    // Jika dari aplikasi bank (BCA/Mandiri/BRI/BNI/SeaBank), top up e-wallet adalah dana keluar
    return "expense";
  }

  if (isIncome && isExpense) {
    // Prioritaskan pola yang lebih spesifik seperti "menerima" / "dana masuk" vs "transfer ke"
    if (
      /\b(dana\s+masuk|uang\s+masuk|transfer\s+masuk|transfer\s+diterima|transaksi\s+kredit|dikreditkan|dikredit|anda\s+menerima|kamu\s+(?:berhasil\s+)?(?:menerima|dapat|mendapat)|berhasil\s+diterima)\b/i.test(
        cleanedText
      )
    ) {
      return "income";
    }
    return "expense";
  }

  // Default aman untuk notifikasi transaksi yang tidak menyebut arah secara eksplisit
  return "expense";
}

function extractTransactionTitle(
  cleanedText: string,
  rawTitle: string,
  appLabel: string,
  type: "income" | "expense"
): string {
  // Cari pola merchant/penerima/pengirim: "untuk <Merchant>", "di <Merchant>", "kepada/ke <Penerima>", "dari <Pengirim>"
  const patterns: Array<{ regex: RegExp; prefix: string }> = [
    {
      regex: /\bqris\s+(?:di|ke|untuk)\s+([A-Za-z0-9&'.,\-\s]{2,60}?)(?=\s+(?:sebesar|senilai|nominal|rp|idr|telah|pada|berhasil|sukses|tgl|tanggal|\d{2}[\/\-])|\s*[;\n]|\.(?:\s|$)|$)/i,
      prefix: "QRIS ",
    },
    {
      regex: /\b(?:pembayaran|bayar|membayar|belanja|transaksi)\s+(?:(?:sebesar|senilai|nominal)\s+)?(?:(?:rp\.?|idr)\s*[\d.,]+\s+)?(?:di|ke|untuk)\s+([A-Za-z0-9&'.,\-\s]{2,60}?)(?=\s+(?:sebesar|senilai|nominal|rp|idr|telah|pada|berhasil|sukses|tgl|tanggal|\d{2}[\/\-])|\s*[;\n]|\.(?:\s|$)|$)/i,
      prefix: "",
    },
    {
      regex: /\btransfer\s+(?:(?:senilai|sebesar|nominal)\s*(?:(?:rp\.?|idr)\s*)?[\d.,]+\s+)?(?:kepada|ke)\s+([A-Za-z0-9&'.\-\s]{2,50}?)(?=\s+(?:sebesar|senilai|nominal|rp|idr|telah|pada|berhasil|sukses|tgl|tanggal|no\.?|rek|\d{2}\s+[a-z]{3})|\s*-\s|[.;\n]|$)/i,
      prefix: "Transfer ke ",
    },
    {
      regex: /\b(?:menerima(?:\s+dana|\s+transfer)?|transfer|dana\s+masuk|uang\s+masuk)\s+(?:(?:senilai|sebesar|nominal)\s*(?:(?:rp\.?|idr)\s*)?[\d.,]+\s+)?dari\s+([A-Za-z0-9&'.\-\s]{2,50}?)(?=\s+(?:sebesar|senilai|nominal|rp|idr|telah|pada|berhasil|sukses|tgl|tanggal|no\.?|rek|\d{2}\s+[a-z]{3})|\s*-\s|[.;\n]|$)/i,
      prefix: "Transfer dari ",
    },
    {
      regex: /\b(?:kirim\s+(?:uang|dana)|mengirim)\s+(?:(?:senilai|sebesar|nominal)\s+)?(?:(?:rp\.?|idr)\s*[\d.,]+\s+)?(?:kepada|ke)\s+([A-Za-z0-9&'.\-\s]{2,50}?)(?=\s+(?:sebesar|senilai|nominal|rp|idr|telah|pada|berhasil|sukses|no\.?|rek)|\s*-\s|[.;\n]|$)/i,
      prefix: "Transfer ke ",
    },
    {
      regex: /\btop\s*up\s+([A-Za-z0-9&'.\-\s]{2,30}?)(?=\s+(?:sebesar|senilai|rp|idr|berhasil|sukses)|[.,;\n]|$)/i,
      prefix: "Top Up ",
    },
  ];

  for (const { regex, prefix } of patterns) {
    const m = regex.exec(cleanedText);
    if (m && m[1]) {
      const entity = m[1].replace(/\s+/g, " ").trim();
      if (entity.length >= 2 && !/^(rekening|saldo|anda)$/i.test(entity)) {
        return `${prefix}${entity}`.slice(0, 80);
      }
    }
  }

  const cleanHeading = rawTitle.replace(/\s+/g, " ").trim();
  if (
    cleanHeading.length >= 4 &&
    cleanHeading.length <= 60 &&
    cleanHeading.toLowerCase() !== appLabel.toLowerCase()
  ) {
    return `${cleanHeading} (${appLabel})`.slice(0, 80);
  }

  return type === "income"
    ? `Dana Masuk ${appLabel}`
    : `Transaksi ${appLabel}`;
}

function suggestCategoryName(
  text: string,
  type: "income" | "expense"
): string | null {
  if (type === "income") {
    if (/\b(gaji|payroll)\b/i.test(text)) return "Gaji";
    if (/\b(bunga|dividen|investasi)\b/i.test(text)) return "Investasi & Bunga";
    if (/\b(cashback|hadiah|reward)\b/i.test(text)) return "Cashback & Hadiah";
    return "Pemasukan Lainnya";
  }

  if (/\b(kopi|coffee|cafe|resto|warung|warteg|makan|gofood|shopeefood|grabfood|bakery|kfc|mcd)\b/i.test(text)) {
    return "Makan & Minum";
  }
  if (/\b(indomaret|alfamart|alfamidi|superindo|hypermart|minimarket|tokopedia|shopee|blibli|lazada)\b/i.test(text)) {
    return "Belanja Harian";
  }
  if (/\b(goride|gocar|grab|bluebird|spbu|pertamina|parkir|tol|kai|mrt|transjakarta)\b/i.test(text)) {
    return "Transportasi";
  }
  if (/\b(pln|pdam|listrik|bpjs|indihome|biznet|telkomsel|indosat|xl|pulsa|kuota)\b/i.test(text)) {
    return "Tagihan & Utilitas";
  }
  if (/\b(biaya\s+admin|admin\s+fee)\b/i.test(text)) {
    return "Biaya Admin";
  }
  return null;
}

/**
 * Mencocokkan dompet berdasarkan `notifKeywords` (dan nama dompet sebagai fallback).
 */
export function matchWalletByKeywords(
  appLabel: string,
  fullText: string,
  wallets: WalletKeywordCandidate[]
): { walletId: string | null; walletName: string | null; matched: boolean } {
  const haystackApp = appLabel.toLowerCase();
  const haystackFull = `${appLabel} ${fullText}`.toLowerCase();

  let bestScore = 0;
  let bestWallet: WalletKeywordCandidate | null = null;

  for (const wallet of wallets) {
    let score = 0;
    const keywords = [
      ...wallet.notifKeywords.map((k) => k.trim().toLowerCase()).filter(Boolean),
    ];

    for (const kw of keywords) {
      if (haystackApp === kw || haystackApp.includes(kw)) {
        score = Math.max(score, 100 + kw.length);
      } else if (haystackFull.includes(kw)) {
        score = Math.max(score, 70 + kw.length);
      }
    }

    const walletNameLower = wallet.name.trim().toLowerCase();
    if (walletNameLower.length >= 2) {
      if (haystackApp === walletNameLower || haystackApp.includes(walletNameLower)) {
        score = Math.max(score, 90 + walletNameLower.length);
      } else if (haystackFull.includes(walletNameLower)) {
        score = Math.max(score, 50 + walletNameLower.length);
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestWallet = wallet;
    }
  }

  if (bestWallet) {
    return {
      walletId: bestWallet.id,
      walletName: bestWallet.name,
      matched: true,
    };
  }

  return {
    walletId: wallets[0]?.id ?? null,
    walletName: wallets[0]?.name ?? null,
    matched: false,
  };
}

/**
 * Menghasilkan hash SHA-256 anti-duplikasi dalam jendela waktu 5 menit.
 */
export function computeNotifIdempotencyHash(params: {
  appLabel: string;
  type: "income" | "expense";
  amount: number;
  title: string;
  timestamp: Date;
  windowOffset?: number;
}): string {
  const FIVE_MINUTES_MS = 5 * 60 * 1000;
  const bucket =
    Math.floor(params.timestamp.getTime() / FIVE_MINUTES_MS) +
    (params.windowOffset ?? 0);

  const normalizedCore = [
    String(bucket),
    params.appLabel.trim().toLowerCase(),
    params.type,
    params.amount.toFixed(2),
    params.title.trim().toLowerCase().replace(/\s+/g, " "),
  ].join("|");

  return crypto.createHash("sha256").update(normalizedCore).digest("hex");
}

/**
 * Parser cerdas notifikasi transaksi bank & e-Wallet Indonesia.
 */
export function parseBankNotification(
  input: NotifInput,
  wallets: WalletKeywordCandidate[]
): ParsedNotifResult {
  const titlePart = (input.title ?? "").trim();
  const textPart = (input.text ?? "").trim();
  const explicitRaw = (input.rawText ?? "").trim();

  const rawText =
    explicitRaw ||
    [titlePart, textPart].filter(Boolean).join(" - ").trim();

  const appLabel = resolveAppLabel(input, rawText);

  if (!rawText) {
    return {
      status: "ignored",
      reason: "Isi notifikasi kosong.",
      appLabel,
      rawText: "",
    };
  }

  // 1. Wajib mengandung nominal Rupiah (Rp/IDR) ATAU angka kontekstual bank ("sebesar 6.000") dengan penanda transaksi
  const hasCompletedMarker = COMPLETED_TX_MARKERS.test(rawText);
  const hasExplicitRupiah = /\b(?:rp\.?|idr)\s*\d/i.test(rawText);
  const hasContextualAmount =
    hasCompletedMarker &&
    /\b(?:sebesar|senilai|nominal|sejumlah)\s+(?:(?:rp\.?|idr)\s*)?\d/i.test(rawText);

  if (!hasExplicitRupiah && !hasContextualAmount) {
    return {
      status: "ignored",
      reason: "Notifikasi tidak mengandung nominal Rupiah (Rp/IDR), diabaikan sebagai non-transaksi/promo.",
      appLabel,
      rawText,
    };
  }

  // 2. Tolak notifikasi promosi/asuransi/teaser yang bukan mutasi transaksi nyata
  const isHardPromo = PROMO_HARD_REJECT_PATTERNS.some((p) => p.test(rawText));
  const isPromoLike = PROMO_ONLY_PATTERNS.some((p) => p.test(rawText));
  if (isHardPromo || (isPromoLike && !hasCompletedMarker)) {
    return {
      status: "ignored",
      reason: "Terdeteksi sebagai notifikasi promo, penawaran, atau kode OTP.",
      appLabel,
      rawText,
    };
  }

  // 3. Hapus teks saldo ("Saldo akhir", "Sisa saldo", "Saldo tersedia") sebelum membaca nominal
  const cleanedText = stripBalanceClauses(rawText);
  const amount = extractRupiahAmount(cleanedText);

  if (amount === null || amount <= 0) {
    return {
      status: "ignored",
      reason:
        "Nominal yang ditemukan hanya berasal dari informasi saldo akhir/sisa saldo, bukan nominal transaksi.",
      appLabel,
      rawText,
    };
  }

  // 4. Tentukan arah transaksi (income vs expense)
  const type = detectDirection(cleanedText, appLabel);

  // 5. Susun judul & saran kategori
  const txTitle = extractTransactionTitle(cleanedText, titlePart, appLabel, type);
  const suggestedCategoryName = suggestCategoryName(cleanedText, type);

  // 6. Cocokkan dompet via notifKeywords
  const walletMatch = matchWalletByKeywords(appLabel, rawText, wallets);

  // 7. Waktu transaksi & hash idempotency 5 menit
  let txDate = new Date();
  if (input.timestamp instanceof Date && !Number.isNaN(input.timestamp.getTime())) {
    txDate = input.timestamp;
  } else if (typeof input.timestamp === "number" && Number.isFinite(input.timestamp)) {
    txDate = new Date(input.timestamp);
  } else if (typeof input.timestamp === "string" && input.timestamp.trim()) {
    const parsed = new Date(input.timestamp);
    if (!Number.isNaN(parsed.getTime())) txDate = parsed;
  }

  const idempotencyHash = computeNotifIdempotencyHash({
    appLabel,
    type,
    amount,
    title: txTitle,
    timestamp: txDate,
  });

  return {
    status: "parsed",
    appLabel,
    type,
    amount,
    title: txTitle,
    suggestedCategoryName,
    matchedWalletId: walletMatch.walletId,
    matchedWalletName: walletMatch.walletName,
    walletMatchedByKeyword: walletMatch.matched,
    idempotencyHash,
    transactionDate: txDate,
    rawText,
  };
}
