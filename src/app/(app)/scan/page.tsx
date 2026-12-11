"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Eye,
  FileCheck2,
  FileText,
  ImagePlus,
  Layers,
  Plus,
  RotateCcw,
  ScanLine,
  Trash2,
} from "lucide-react";
import { useAppActions } from "@/components/AppShell";
import {
  formatDateInputWIB,
  formatTimeInputWIB,
} from "@/lib/date";
import { formatRupiah } from "@/lib/format";
import {
  ParsedReceiptResult,
  parseIndonesianReceipt,
} from "@/lib/parsers/receipt-parser";
import {
  preprocessReceiptImage,
  ProcessedReceiptImage,
} from "@/lib/receipt-image";
import { CategoryDTO, SplitItemDTO, WalletDTO } from "@/lib/types";

interface EditableItemRow {
  id: string;
  name: string;
  amount: string;
  categoryId: string;
}

function makeRowId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function translateTesseractStatus(status: string): string {
  const lower = status.toLowerCase();
  if (lower.includes("loading tesseract")) return "Memuat mesin OCR...";
  if (lower.includes("initializing tesseract")) return "Menyiapkan pengenal teks...";
  if (lower.includes("loading language")) {
    return "Memuat paket bahasa Indonesia & Inggris...";
  }
  if (lower.includes("initializing api")) return "Menyiapkan pembacaan struk...";
  if (lower.includes("recognizing text")) return "Membaca teks pada foto struk...";
  return "Memproses gambar struk...";
}

export default function ScanReceiptPage() {
  const { refreshTick, triggerRefresh } = useAppActions();

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [wallets, setWallets] = useState<WalletDTO[]>([]);
  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(true);

  // Image & OCR state
  const [enhanceContrast, setEnhanceContrast] = useState(true);
  const [processedImage, setProcessedImage] =
    useState<ProcessedReceiptImage | null>(null);
  const [previewMode, setPreviewMode] = useState<"original" | "ocr">("original");

  const [scanning, setScanning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatusText, setOcrStatusText] = useState("");
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [parsedResult, setParsedResult] = useState<ParsedReceiptResult | null>(
    null
  );

  // Editable confirmation form state
  const [txType, setTxType] = useState<"expense" | "income">("expense");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [walletId, setWalletId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [dateStr, setDateStr] = useState(() => formatDateInputWIB());
  const [timeStr, setTimeStr] = useState(() => formatTimeInputWIB());
  const [notes, setNotes] = useState("");
  const [useSplit, setUseSplit] = useState(false);
  const [itemRows, setItemRows] = useState<EditableItemRow[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [aiCleaning, setAiCleaning] = useState(false);
  const [aiCleanNotice, setAiCleanNotice] = useState<string | null>(null);
  const [savedSummary, setSavedSummary] = useState<{
    title: string;
    amount: number;
    walletName: string;
  } | null>(null);

  const loadOptions = useCallback(async () => {
    setLoadingOptions(true);
    try {
      const [wRes, cRes, aiRes] = await Promise.all([
        fetch("/api/wallets?includeArchived=false", { cache: "no-store" }),
        fetch("/api/categories?includeArchived=false", { cache: "no-store" }),
        fetch("/api/ai/providers?statusOnly=true", { cache: "no-store" }),
      ]);
      const wJson = await wRes.json();
      const cJson = await cRes.json();
      const aiJson = aiRes.ok ? await aiRes.json() : null;
      const loadedWallets: WalletDTO[] = wJson?.wallets ?? [];
      const loadedCategories: CategoryDTO[] = cJson?.categories ?? [];
      setWallets(loadedWallets);
      setCategories(loadedCategories);
      setAiAvailable(Boolean(aiJson?.aiAvailable));
      if (loadedWallets.length > 0) {
        setWalletId((prev) => prev || loadedWallets[0].id);
      }
      const firstExp = loadedCategories.find((c) => c.type === "expense");
      if (firstExp) {
        setCategoryId((prev) => prev || firstExp.id);
      }
    } finally {
      setLoadingOptions(false);
    }
  }, []);

  useEffect(() => {
    loadOptions();
  }, [loadOptions, refreshTick]);

  const matchingCategories = useMemo(
    () => categories.filter((c) => c.type === txType),
    [categories, txType]
  );

  useEffect(() => {
    if (categoryId && matchingCategories.some((c) => c.id === categoryId)) {
      return;
    }
    setCategoryId(matchingCategories[0]?.id ?? "");
  }, [txType, matchingCategories, categoryId]);

  const itemsSum = useMemo(() => {
    return itemRows.reduce((sum, row) => {
      const v = Number(row.amount);
      return sum + (Number.isFinite(v) && v > 0 ? v : 0);
    }, 0);
  }, [itemRows]);

  const parsedAmountNumber = Number(amount || 0);
  const splitDiff = useSplit ? parsedAmountNumber - itemsSum : 0;

  function applyParsedToForm(parsed: ParsedReceiptResult) {
    setTxType("expense");
    setTitle(parsed.merchantName || "Belanja Nota");
    setAmount(parsed.totalAmount !== null ? String(parsed.totalAmount) : "");
    setDateStr(parsed.date || formatDateInputWIB());
    setTimeStr(parsed.time || formatTimeInputWIB());
    setNotes("");
    setSubmitError(null);

    const expenseCats = categories.filter((c) => c.type === "expense");
    const matchedCat = parsed.suggestedCategoryName
      ? expenseCats.find(
          (c) =>
            c.name.toLowerCase() === parsed.suggestedCategoryName?.toLowerCase()
        )
      : null;
    const defaultCatId = matchedCat?.id ?? expenseCats[0]?.id ?? "";
    setCategoryId(defaultCatId);

    if (parsed.items.length > 0) {
      const rows: EditableItemRow[] = parsed.items.map((item) => ({
        id: makeRowId(),
        name: item.quantity ? `${item.name} (${item.quantity}x)` : item.name,
        amount: String(item.amount),
        categoryId: defaultCatId,
      }));
      setItemRows(rows);
      // Aktifkan split otomatis hanya jika terdapat >= 2 item dan jumlahnya cocok dengan total
      const sum = parsed.items.reduce((acc, it) => acc + it.amount, 0);
      const matchesTotal =
        parsed.totalAmount !== null && Math.abs(sum - parsed.totalAmount) <= 1;
      setUseSplit(parsed.items.length >= 2 && matchesTotal);
    } else {
      setItemRows([]);
      setUseSplit(false);
    }
  }

  async function handleFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Reset input agar file yang sama bisa dipilih ulang jika perlu
    e.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setOcrError("Pilih file gambar (JPG, PNG, atau WebP) dari kamera atau galeri.");
      return;
    }

    setSavedSummary(null);
    setOcrError(null);
    setSubmitError(null);
    setParsedResult(null);
    setScanning(true);
    setOcrProgress(5);
    setOcrStatusText("Memperkecil resolusi & meningkatkan kontras nota...");

    let prepared: ProcessedReceiptImage | null = null;
    try {
      prepared = await preprocessReceiptImage(file, {
        maxWidth: 1400,
        enhanceContrast,
      });
      setProcessedImage(prepared);
      setPreviewMode("original");
      setOcrProgress(18);
      setOcrStatusText("Menyiapkan OCR Bahasa Indonesia & Inggris...");

      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("ind+eng", 1, {
        logger: (message: { status?: string; progress?: number }) => {
          if (message?.status) {
            setOcrStatusText(translateTesseractStatus(message.status));
          }
          if (typeof message?.progress === "number") {
            const pct =
              message.status === "recognizing text"
                ? 30 + Math.round(message.progress * 68)
                : 18 + Math.round(message.progress * 12);
            setOcrProgress(Math.min(99, pct));
          }
        },
      });

      try {
        const recognition = await worker.recognize(prepared.ocrDataUrl);
        const extractedText = recognition.data?.text ?? "";
        const parsed = parseIndonesianReceipt(extractedText);
        setParsedResult(parsed);
        applyParsedToForm(parsed);
        setOcrProgress(100);
        setOcrStatusText("Pembacaan nota selesai.");
      } finally {
        await worker.terminate();
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal memproses OCR pada gambar nota.";
      setOcrError(
        `${msg} Anda tetap dapat mengisi detail transaksi secara manual sambil melihat foto nota.`
      );
      if (prepared) {
        const fallbackParsed = parseIndonesianReceipt("");
        setParsedResult(fallbackParsed);
        applyParsedToForm(fallbackParsed);
      }
    } finally {
      setScanning(false);
    }
  }

  function handleResetScan() {
    setProcessedImage(null);
    setParsedResult(null);
    setOcrError(null);
    setSubmitError(null);
    setAiCleanNotice(null);
    setSavedSummary(null);
    setOcrProgress(0);
    setOcrStatusText("");
  }

  async function handleAiCleanReceipt() {
    if (!aiAvailable || aiCleaning) return;
    setAiCleaning(true);
    setSubmitError(null);
    setAiCleanNotice(null);
    try {
      const res = await fetch("/api/ai/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task: "clean_receipt",
          rawText: parsedResult?.rawText ?? "",
          currentMerchant: title,
          currentItems: itemRows.map((r) => ({
            name: r.name,
            amount: Number(r.amount || 0),
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setSubmitError(json?.error || "AI gagal merapikan teks nota.");
        return;
      }

      const cleaned = json?.cleaned;
      if (cleaned?.merchantName) {
        setTitle(cleaned.merchantName);
      }
      if (cleaned?.suggestedCategoryId) {
        setCategoryId(cleaned.suggestedCategoryId);
      }
      if (Array.isArray(cleaned?.items) && cleaned.items.length > 0) {
        setItemRows(
          cleaned.items.map(
            (it: { name: string; amount: number; categoryId?: string | null }) => ({
              id: makeRowId(),
              name: it.name,
              amount: String(it.amount),
              categoryId:
                it.categoryId ||
                cleaned.suggestedCategoryId ||
                categoryId ||
                "",
            })
          )
        );
      }

      const providerLabel = json?.usedProvider
        ? `${json.usedProvider.providerName} (${json.usedProvider.modelId})`
        : "AI";
      setAiCleanNotice(
        `Nama merchant dan item dirapikan oleh ${providerLabel}. Periksa kembali sebelum menyimpan.`
      );
    } catch {
      setSubmitError("Gagal terhubung ke endpoint AI.");
    } finally {
      setAiCleaning(false);
    }
  }

  function addItemRow() {
    setUseSplit(true);
    setItemRows((prev) => [
      ...prev,
      {
        id: makeRowId(),
        name: "",
        amount: "",
        categoryId: categoryId || matchingCategories[0]?.id || "",
      },
    ]);
  }

  function updateItemRow(
    id: string,
    field: keyof Omit<EditableItemRow, "id">,
    value: string
  ) {
    setItemRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  }

  function removeItemRow(id: string) {
    setItemRows((prev) => {
      const next = prev.filter((r) => r.id !== id);
      if (next.length === 0) setUseSplit(false);
      return next;
    });
  }

  function addRemainderRow() {
    if (splitDiff <= 0) return;
    setItemRows((prev) => [
      ...prev,
      {
        id: makeRowId(),
        name: "Pajak / Biaya Lainnya",
        amount: String(Math.round(splitDiff)),
        categoryId: categoryId || matchingCategories[0]?.id || "",
      },
    ]);
  }

  async function handleSaveTransaction(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitError(null);

    if (!walletId) {
      setSubmitError("Pilih dompet terlebih dahulu.");
      return;
    }

    if (!title.trim()) {
      setSubmitError("Nama merchant atau judul transaksi wajib diisi.");
      return;
    }

    const totalNum = Number(amount);
    if (!Number.isFinite(totalNum) || totalNum <= 0) {
      setSubmitError("Nominal total transaksi harus lebih besar dari 0.");
      return;
    }

    let itemsPayload: SplitItemDTO[] = [];
    if (useSplit && itemRows.length > 0) {
      for (const row of itemRows) {
        const itemAmt = Number(row.amount);
        if (!row.name.trim()) {
          setSubmitError("Setiap baris item harus memiliki nama.");
          return;
        }
        if (!Number.isFinite(itemAmt) || itemAmt <= 0) {
          setSubmitError(`Nominal item "${row.name}" harus lebih besar dari 0.`);
          return;
        }
        const matchedCat = categories.find((c) => c.id === row.categoryId);
        itemsPayload.push({
          name: row.name.trim(),
          amount: itemAmt,
          categoryId: row.categoryId || null,
          categoryName: matchedCat?.name ?? null,
        });
      }

      if (Math.abs(itemsSum - totalNum) > 0.01) {
        setSubmitError(
          `Jumlah rincian item (${formatRupiah(itemsSum)}) belum sama dengan nominal total (${formatRupiah(totalNum)}). Gunakan tombol penyesuaian di bagian rincian item.`
        );
        return;
      }
    }

    let resolvedCategoryId: string | null = categoryId || null;
    if (useSplit && itemsPayload.length > 0) {
      const distinctCats = new Set(
        itemsPayload.map((it) => it.categoryId).filter(Boolean)
      );
      resolvedCategoryId =
        distinctCats.size === 1 ? Array.from(distinctCats)[0] ?? null : null;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: txType,
          walletId,
          categoryId: resolvedCategoryId,
          amount: totalNum,
          title: title.trim(),
          notes: notes.trim() || null,
          items: itemsPayload,
          rawText: parsedResult?.rawText || null,
          source: "receipt_scan",
          date: dateStr,
          time: timeStr,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setSubmitError(json?.error || "Gagal menyimpan transaksi hasil scan.");
        return;
      }

      const walletName =
        wallets.find((w) => w.id === walletId)?.name ?? "Dompet";
      setSavedSummary({
        title: title.trim(),
        amount: totalNum,
        walletName,
      });
      triggerRefresh();
    } catch {
      setSubmitError("Terjadi kesalahan jaringan saat menyimpan transaksi.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Hidden File Inputs for Rear Camera & Gallery */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileSelected}
        className="sr-only"
        aria-label="Ambil foto nota dengan kamera belakang"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelected}
        className="sr-only"
        aria-label="Pilih foto nota dari galeri"
      />

      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
            Scan Nota Pembayaran
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Foto struk belanja atau pilih dari galeri. Ekstraksi OCR dijalankan
            langsung di perangkat Anda (Bahasa Indonesia &amp; Inggris).
          </p>
        </div>

        {processedImage && !scanning && (
          <button
            type="button"
            onClick={handleResetScan}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-semibold text-[#111827] hover:bg-[#F3F4F6]"
          >
            <RotateCcw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Scan Nota Lain</span>
          </button>
        )}
      </div>

      {/* Saved Success State */}
      {savedSummary && (
        <section
          role="status"
          className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-6"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2
              className="mt-0.5 h-6 w-6 shrink-0 text-[#047857]"
              strokeWidth={2}
              aria-hidden="true"
            />
            <div className="flex-1">
              <h2 className="text-base font-bold text-[#047857]">
                Transaksi dari Scan Nota Berhasil Disimpan
              </h2>
              <p className="mt-1 text-sm text-[#047857]">
                <strong>{savedSummary.title}</strong> sebesar{" "}
                <strong className="tabular-nums">
                  {formatRupiah(savedSummary.amount)}
                </strong>{" "}
                telah dicatat pada dompet <strong>{savedSummary.walletName}</strong>{" "}
                (sumber: Scan Nota).
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleResetScan}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#5E48E8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#4C37D6]"
                >
                  <ScanLine className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  <span>Scan Nota Berikutnya</span>
                </button>
                <Link
                  href="/transactions"
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-[#5E48E8] bg-white px-4 py-2 text-sm font-semibold text-[#047857] hover:bg-[#F8F9FB]"
                >
                  Lihat Riwayat Transaksi
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Step 1: Capture / Upload Card (shown when no image yet) */}
      {!processedImage && !scanning && !savedSummary && (
        <section
          aria-labelledby="capture-heading"
          className="rounded-xl border border-[#EAECF0] bg-white p-6 sm:p-8"
        >
          <div className="mx-auto max-w-xl text-center">
            <div className="mx-auto mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#F3F1FF] text-[#5E48E8]">
              <ScanLine className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <h2
              id="capture-heading"
              className="text-lg font-bold text-[#111827]"
            >
              Pilih Sumber Foto Struk
            </h2>
            <p className="mt-1.5 text-sm text-[#6B7280]">
              Pastikan tulisan nominal total dan nama toko terlihat jelas serta
              tidak terpotong.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex min-h-[52px] items-center justify-center gap-2.5 rounded-xl bg-[#5E48E8] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#4C37D6] active:bg-[#3F2BC2]"
              >
                <Camera className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                <span>Ambil Foto Kamera</span>
              </button>

              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="inline-flex min-h-[52px] items-center justify-center gap-2.5 rounded-xl border border-[#D1D5DB] bg-white px-5 py-3 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F8F9FB]"
              >
                <ImagePlus className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                <span>Pilih dari Galeri</span>
              </button>
            </div>

            <div className="mt-5 flex justify-center">
              <label className="inline-flex min-h-[44px] items-center gap-2.5 text-left text-xs font-medium text-[#111827]">
                <input
                  type="checkbox"
                  checked={enhanceContrast}
                  onChange={(e) => setEnhanceContrast(e.target.checked)}
                  className="h-4 w-4 rounded border-[#D1D5DB] accent-[#5E48E8]"
                />
                <span>
                  Tingkatkan kontras otomatis via Canvas (disarankan untuk struk
                  thermal pudar)
                </span>
              </label>
            </div>

            {ocrError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-lg border border-[#FED7AA] bg-[#FFF7ED] px-4 py-3 text-left text-xs text-[#C2410C]"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{ocrError}</span>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Step 2: OCR Progress Indicator */}
      {scanning && (
        <section
          aria-label="Progres pembacaan OCR"
          role="status"
          aria-live="polite"
          className="rounded-xl border border-[#EAECF0] bg-white p-6 sm:p-8"
        >
          <div className="mx-auto max-w-lg space-y-4">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="font-semibold text-[#111827]">
                {ocrStatusText || "Memproses gambar struk..."}
              </span>
              <span className="font-bold tabular-nums text-[#047857]">
                {ocrProgress}%
              </span>
            </div>

            <div
              className="h-3 w-full overflow-hidden rounded-full bg-[#F3F4F6]"
              role="progressbar"
              aria-valuenow={ocrProgress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Progres OCR struk"
            >
              <div
                className="h-full rounded-full bg-[#5E48E8] transition-all"
                style={{ width: `${ocrProgress}%` }}
              />
            </div>

            <p className="text-xs text-[#6B7280]">
              Pemindaian pertama kali mengunduh model bahasa Indonesia &amp;
              Inggris ke cache perangkat, selanjutnya akan berjalan lebih cepat.
            </p>
          </div>
        </section>
      )}

      {/* Step 3: Side-by-Side Receipt Preview + Editable Confirmation Form */}
      {processedImage && !scanning && !savedSummary && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Receipt Photo Preview */}
          <section
            aria-labelledby="preview-heading"
            className="space-y-4 rounded-xl border border-[#EAECF0] bg-white p-4 sm:p-5 lg:col-span-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="preview-heading"
                className="text-base font-bold text-[#111827]"
              >
                Pratinjau Foto Struk
              </h2>

              <div
                role="tablist"
                aria-label="Mode tampilan foto struk"
                className="inline-grid grid-cols-2 gap-1 rounded-lg bg-[#F3F4F6] p-0.5 text-xs"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewMode === "original"}
                  onClick={() => setPreviewMode("original")}
                  className={`min-h-[36px] rounded-md px-2.5 font-semibold ${
                    previewMode === "original"
                      ? "bg-white text-[#111827] shadow-xs"
                      : "text-[#6B7280]"
                  }`}
                >
                  Foto Asli
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewMode === "ocr"}
                  onClick={() => setPreviewMode("ocr")}
                  className={`min-h-[36px] rounded-md px-2.5 font-semibold ${
                    previewMode === "ocr"
                      ? "bg-white text-[#111827] shadow-xs"
                      : "text-[#6B7280]"
                  }`}
                >
                  Kontras OCR
                </button>
              </div>
            </div>

            <div className="overflow-hidden rounded-lg border border-[#EAECF0] bg-[#F8F9FB]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={
                  previewMode === "original"
                    ? processedImage.previewDataUrl
                    : processedImage.ocrDataUrl
                }
                alt="Pratinjau foto struk pembayaran"
                width={processedImage.processedWidth}
                height={processedImage.processedHeight}
                className="max-h-[520px] w-full object-contain"
              />
            </div>

            <p className="text-xs tabular-nums text-[#6B7280]">
              Kompresi Canvas: {processedImage.originalWidth}x
              {processedImage.originalHeight}px (
              {formatFileSize(processedImage.originalBytes)}) ke{" "}
              {processedImage.processedWidth}x{processedImage.processedHeight}px (
              {formatFileSize(processedImage.processedBytes)})
            </p>

            {/* Collapsible Raw OCR Text */}
            {parsedResult && (
              <details className="rounded-lg border border-[#EAECF0] bg-[#F8F9FB]">
                <summary className="flex min-h-[44px] items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#111827]">
                  <FileText
                    className="h-4 w-4 text-[#5E48E8]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>Lihat Teks Mentah Hasil OCR</span>
                </summary>
                <pre className="max-h-52 overflow-auto whitespace-pre-wrap border-t border-[#EAECF0] px-3.5 py-3 text-xs text-[#111827]">
                  {parsedResult.rawText || "(Tidak ada teks yang terbaca)"}
                </pre>
              </details>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#EAECF0] bg-white px-3 py-2 text-xs font-semibold text-[#111827] hover:bg-[#F8F9FB]"
              >
                <Camera className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Foto Ulang</span>
              </button>
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#EAECF0] bg-white px-3 py-2 text-xs font-semibold text-[#111827] hover:bg-[#F8F9FB]"
              >
                <ImagePlus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Ganti Gambar</span>
              </button>
            </div>
          </section>

          {/* Right Column: Editable Confirmation Form */}
          <section
            aria-labelledby="confirm-heading"
            className="rounded-xl border border-[#EAECF0] bg-white p-5 sm:p-6 lg:col-span-7"
          >
            <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2
                  id="confirm-heading"
                  className="text-base font-bold text-[#111827]"
                >
                  Konfirmasi Hasil Pembacaan
                </h2>
                <p className="mt-0.5 text-xs text-[#6B7280]">
                  Periksa dan koreksi nominal, kategori, atau item sebelum
                  menyimpan ke buku kas.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {aiAvailable && (
                  <button
                    type="button"
                    disabled={aiCleaning}
                    onClick={handleAiCleanReceipt}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#D9D4FA] bg-[#F3F1FF] px-3 py-1.5 text-xs font-semibold text-[#4C37D6] hover:bg-[#EAE6FF] disabled:opacity-60"
                  >
                    <FileCheck2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>
                      {aiCleaning
                        ? "Merapikan..."
                        : "Rapikan Merchant & Item (AI)"}
                    </span>
                  </button>
                )}
                <span className="rounded-md border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#047857]">
                  Sumber: Scan Nota
                </span>
              </div>
            </div>

            {aiCleanNotice && (
              <div
                role="status"
                className="mb-4 flex items-start gap-2 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2.5 text-xs text-[#047857]"
              >
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{aiCleanNotice}</span>
              </div>
            )}

            {ocrError && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#B45309]"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{ocrError}</span>
              </div>
            )}

            {parsedResult && (
              <div
                className={`mb-4 flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                  parsedResult.totalAmount !== null
                    ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                    : "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]"
                }`}
              >
                <Eye className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <div>
                  {parsedResult.totalAmount !== null ? (
                    <p>
                      Total terdeteksi:{" "}
                      <strong className="tabular-nums">
                        {formatRupiah(parsedResult.totalAmount)}
                      </strong>
                      {parsedResult.matchedTotalLine && (
                        <> dari baris &quot;{parsedResult.matchedTotalLine}&quot;</>
                      )}
                      .
                    </p>
                  ) : (
                    <p>
                      Nominal total belum terbaca otomatis. Silakan ketik
                      nominal total dengan melihat foto struk di samping.
                    </p>
                  )}
                </div>
              </div>
            )}

            <form
              onSubmit={handleSaveTransaction}
              className="space-y-4"
              noValidate
            >
              {/* Title / Merchant */}
              <div>
                <label
                  htmlFor="scan-title"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Nama Merchant / Judul Transaksi
                </label>
                <input
                  id="scan-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Indomaret, Kopi Kenangan"
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm text-[#111827]"
                />
              </div>

              {/* Amount & Type */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="scan-amount"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    Nominal Total (Rp)
                  </label>
                  <input
                    id="scan-amount"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="any"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="Masukkan nominal total"
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-base font-bold tabular-nums text-[#111827]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="scan-type"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    Jenis
                  </label>
                  <select
                    id="scan-type"
                    value={txType}
                    onChange={(e) =>
                      setTxType(e.target.value as "expense" | "income")
                    }
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                  >
                    <option value="expense">Pengeluaran</option>
                    <option value="income">Pemasukan</option>
                  </select>
                </div>
              </div>

              {/* Wallet & Category */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="scan-wallet"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    Dompet
                  </label>
                  <select
                    id="scan-wallet"
                    disabled={loadingOptions}
                    value={walletId}
                    onChange={(e) => setWalletId(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({formatRupiah(w.balance)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="scan-category"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    Kategori{useSplit ? " (Per item)" : ""}
                  </label>
                  <select
                    id="scan-category"
                    disabled={loadingOptions || useSplit}
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827] disabled:bg-[#F8F9FB] disabled:text-[#6B7280]"
                  >
                    <option value="">Tanpa Kategori</option>
                    {matchingCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Date & Time (WIB) */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="scan-date"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    Tanggal Struk (WIB)
                  </label>
                  <input
                    id="scan-date"
                    type="date"
                    value={dateStr}
                    onChange={(e) => setDateStr(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="scan-time"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    Waktu (WIB)
                  </label>
                  <input
                    id="scan-time"
                    type="time"
                    value={timeStr}
                    onChange={(e) => setTimeStr(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827]"
                  />
                </div>
              </div>

              {/* Extracted Line Items (Split Item) */}
              <div className="rounded-lg border border-[#EAECF0] bg-[#F8F9FB] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers
                      className="h-4 w-4 text-[#5E48E8]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-semibold text-[#111827]">
                      Rincian Item Struk ({itemRows.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!useSplit && itemRows.length === 0) {
                        addItemRow();
                      } else {
                        setUseSplit((prev) => !prev);
                      }
                    }}
                    className="min-h-[38px] rounded-md border border-[#D1D5DB] bg-white px-3 py-1 text-xs font-semibold text-[#111827] hover:bg-[#F3F4F6]"
                  >
                    {useSplit ? "Simpan Tanpa Rincian" : "Simpan dengan Rincian"}
                  </button>
                </div>

                {useSplit ? (
                  <div className="mt-3 space-y-2.5">
                    {itemRows.map((row, idx) => (
                      <div
                        key={row.id}
                        className="rounded-lg border border-[#EAECF0] bg-white p-2.5"
                      >
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                          <div className="sm:col-span-5">
                            <label
                              htmlFor={`scan-item-name-${row.id}`}
                              className="mb-1 block text-xs font-medium text-[#6B7280]"
                            >
                              Item {idx + 1}
                            </label>
                            <input
                              id={`scan-item-name-${row.id}`}
                              type="text"
                              value={row.name}
                              onChange={(e) =>
                                updateItemRow(row.id, "name", e.target.value)
                              }
                              className="min-h-[40px] w-full rounded-md border border-[#D1D5DB] px-2.5 py-1.5 text-sm text-[#111827]"
                            />
                          </div>
                          <div className="sm:col-span-4">
                            <label
                              htmlFor={`scan-item-cat-${row.id}`}
                              className="mb-1 block text-xs font-medium text-[#6B7280]"
                            >
                              Kategori
                            </label>
                            <select
                              id={`scan-item-cat-${row.id}`}
                              value={row.categoryId}
                              onChange={(e) =>
                                updateItemRow(
                                  row.id,
                                  "categoryId",
                                  e.target.value
                                )
                              }
                              className="min-h-[40px] w-full rounded-md border border-[#D1D5DB] bg-white px-2 py-1.5 text-sm text-[#111827]"
                            >
                              <option value="">Tanpa Kategori</option>
                              {matchingCategories.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="flex items-end gap-1.5 sm:col-span-3">
                            <div className="flex-1">
                              <label
                                htmlFor={`scan-item-amt-${row.id}`}
                                className="mb-1 block text-xs font-medium text-[#6B7280]"
                              >
                                Nominal
                              </label>
                              <input
                                id={`scan-item-amt-${row.id}`}
                                type="number"
                                inputMode="numeric"
                                min="1"
                                value={row.amount}
                                onChange={(e) =>
                                  updateItemRow(
                                    row.id,
                                    "amount",
                                    e.target.value
                                  )
                                }
                                className="min-h-[40px] w-full rounded-md border border-[#D1D5DB] px-2.5 py-1.5 text-sm tabular-nums text-[#111827]"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => removeItemRow(row.id)}
                              aria-label={`Hapus item ${idx + 1}`}
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#FED7AA] text-[#C2410C] hover:bg-[#FFF7ED]"
                            >
                              <Trash2
                                className="h-4 w-4"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={addItemRow}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-md border border-dashed border-[#5E48E8] bg-white px-3 py-1 text-xs font-semibold text-[#047857] hover:bg-[#ECFDF5]"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                        Tambah Item
                      </button>

                      <span className="text-xs font-semibold tabular-nums text-[#111827]">
                        Jumlah item: {formatRupiah(itemsSum)}
                      </span>
                    </div>

                    {Math.abs(splitDiff) > 0.01 && (
                      <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-2.5 text-xs text-[#B45309]">
                        <p className="tabular-nums">
                          Selisih terhadap nominal total:{" "}
                          <strong>{formatRupiah(splitDiff)}</strong> (biasanya
                          PPN, biaya layanan, atau diskon).
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setAmount(String(itemsSum))}
                            className="rounded border border-[#B45309] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#B45309] hover:bg-[#FFFBEB]"
                          >
                            Ubah Total jadi {formatRupiah(itemsSum)}
                          </button>
                          {splitDiff > 0 && (
                            <button
                              type="button"
                              onClick={addRemainderRow}
                              className="rounded border border-[#D9D4FA] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#4C37D6] hover:bg-[#F3F1FF]"
                            >
                              Tambah Baris Selisih ({formatRupiah(splitDiff)})
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="mt-1.5 text-xs text-[#6B7280]">
                    {itemRows.length > 0
                      ? `${itemRows.length} item terdeteksi dari struk. Klik "Simpan dengan Rincian" jika ingin memecah transaksi per item/kategori.`
                      : "Aktifkan jika ingin menyimpan rincian item belanja ke dalam transaksi."}
                  </p>
                )}
              </div>

              {/* Notes */}
              <div>
                <label
                  htmlFor="scan-notes"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Catatan (Opsional)
                </label>
                <textarea
                  id="scan-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Catatan tambahan untuk transaksi ini"
                  className="w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm text-[#111827]"
                />
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-[#FED7AA] bg-[#FFF7ED] px-3.5 py-2.5 text-xs text-[#C2410C]"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 border-t border-[#F3F4F6] pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={handleResetScan}
                  className="min-h-[44px] rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-semibold text-[#111827] hover:bg-[#F3F4F6]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting || wallets.length === 0}
                  className="min-h-[46px] rounded-lg bg-[#5E48E8] px-6 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#4C37D6] active:bg-[#3F2BC2] disabled:opacity-60"
                >
                  {submitting
                    ? "Menyimpan..."
                    : "Simpan Transaksi Scan Nota"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
