"use client";

import { ChangeEvent, useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";
import { useAppActions } from "@/components/AppShell";
import { formatDisplayDateTimeWIB } from "@/lib/date";

interface BackupCounts {
  wallets: number;
  categories: number;
  transactions: number;
  debts: number;
  debtPayments: number;
  recurring: number;
  goals: number;
}

interface ParsedBackupPreview {
  fileName: string;
  exportedAt: string | null;
  counts: BackupCounts;
  rawPayload: Record<string, unknown>;
}

const TABLE_LABELS: Array<{ key: keyof BackupCounts; label: string }> = [
  { key: "wallets", label: "Dompet" },
  { key: "categories", label: "Kategori" },
  { key: "transactions", label: "Transaksi" },
  { key: "debts", label: "Hutang & Piutang" },
  { key: "debtPayments", label: "Riwayat Cicilan" },
  { key: "recurring", label: "Transaksi Berulang" },
  { key: "goals", label: "Target Tabungan" },
];

export default function BackupPage() {
  const { refreshTick, triggerRefresh } = useAppActions();

  const [counts, setCounts] = useState<BackupCounts | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Restore state
  const [preview, setPreview] = useState<ParsedBackupPreview | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/backup?summary=true", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Gagal memuat ringkasan database.");
        return;
      }
      setCounts(json?.counts ?? null);
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary, refreshTick]);

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    setFileError(null);
    setPreview(null);
    setConfirmOverwrite(false);
    setNotice(null);

    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);

      if (!parsed || typeof parsed !== "object" || !parsed.data) {
        setFileError(
          "File JSON tidak memiliki struktur backup KasKu yang valid (objek 'data' tidak ditemukan)."
        );
        return;
      }

      const d = parsed.data;
      if (
        !Array.isArray(d.wallets) ||
        !Array.isArray(d.categories) ||
        !Array.isArray(d.transactions)
      ) {
        setFileError(
          "File backup harus memuat daftar wallets, categories, dan transactions."
        );
        return;
      }

      setPreview({
        fileName: file.name,
        exportedAt:
          typeof parsed.exportedAt === "string" ? parsed.exportedAt : null,
        counts: {
          wallets: d.wallets.length,
          categories: d.categories.length,
          transactions: d.transactions.length,
          debts: Array.isArray(d.debts) ? d.debts.length : 0,
          debtPayments: Array.isArray(d.debtPayments)
            ? d.debtPayments.length
            : 0,
          recurring: Array.isArray(d.recurring) ? d.recurring.length : 0,
          goals: Array.isArray(d.goals) ? d.goals.length : 0,
        },
        rawPayload: parsed,
      });
    } catch {
      setFileError("Gagal membaca file JSON. Pastikan file tidak rusak.");
    }
  }

  async function handleRestore() {
    if (!preview || !confirmOverwrite) return;
    setRestoring(true);
    setFileError(null);
    setNotice(null);

    try {
      const res = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(preview.rawPayload),
      });
      const json = await res.json();
      if (!res.ok) {
        setFileError(json?.error || "Gagal memulihkan data backup.");
        return;
      }

      setNotice(
        json?.message || "Seluruh data database berhasil dipulihkan dari backup."
      );
      setPreview(null);
      setConfirmOverwrite(false);
      triggerRefresh();
    } catch {
      setFileError("Terjadi kesalahan jaringan saat memulihkan backup.");
    } finally {
      setRestoring(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
          Backup &amp; Restore Data
        </h1>
        <p className="mt-1 text-sm text-[#6B7280]">
          Unduh cadangan penuh seluruh tabel database dalam satu file JSON dan
          pulihkan kembali tanpa merusak relasi antar-tabel.
        </p>
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-sm text-[#047857]"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Tutup pemberitahuan"
            className="flex h-8 w-8 items-center justify-center rounded text-[#047857] hover:bg-[#D1FAE5]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-4 text-sm text-[#C2410C]"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadSummary}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#C2410C] bg-white px-3 py-1.5 text-xs font-semibold text-[#C2410C]"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Muat Ulang</span>
          </button>
        </div>
      )}

      {/* Current Database Record Counts */}
      <section
        aria-labelledby="db-summary-heading"
        className="rounded-xl border border-[#EAECF0] bg-white p-5"
      >
        <h2
          id="db-summary-heading"
          className="text-base font-bold text-[#111827]"
        >
          Status Data Saat Ini di Database
        </h2>

        {loading && !counts ? (
          <p className="mt-3 text-sm text-[#6B7280]">
            Menghitung jumlah data saat ini...
          </p>
        ) : counts ? (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {TABLE_LABELS.map((item) => (
              <div
                key={item.key}
                className="rounded-lg border border-[#F3F4F6] bg-[#F8F9FB] px-3 py-2.5"
              >
                <p className="text-[11px] font-medium text-[#6B7280]">
                  {item.label}
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums text-[#111827]">
                  {counts[item.key]}
                </p>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      {/* Two-Column Action Grid: Export & Restore */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Export JSON Card */}
        <section
          aria-labelledby="export-heading"
          className="flex flex-col justify-between rounded-xl border border-[#EAECF0] bg-white p-5 sm:p-6"
        >
          <div>
            <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#F3F1FF] text-[#5E48E8]">
              <FileJson className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <h2
              id="export-heading"
              className="text-lg font-bold text-[#111827]"
            >
              Export Full JSON Backup
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#6B7280]">
              Menyimpan seluruh data dompet, kategori, transaksi (termasuk split
              item), hutang/piutang, riwayat cicilan, transaksi berulang, dan
              target tabungan beserta seluruh UUID aslinya.
            </p>
          </div>

          <div className="mt-6">
            <a
              href="/api/backup"
              download
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#5E48E8] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#4C37D6] active:bg-[#3F2BC2]"
            >
              <Download className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              <span>Unduh File Backup (.json)</span>
            </a>
          </div>
        </section>

        {/* Restore JSON Card */}
        <section
          aria-labelledby="restore-heading"
          className="rounded-xl border border-[#EAECF0] bg-white p-5 sm:p-6"
        >
          <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#FFFBEB] text-[#B45309]">
            <Upload className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <h2
            id="restore-heading"
            className="text-lg font-bold text-[#111827]"
          >
            Restore dari File JSON
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#6B7280]">
            Pilih file backup <code>.json</code> hasil export KasKu. Proses
            pemulihan dijalankan secara atomik dalam satu transaksi database.
          </p>

          <div className="mt-4">
            <label
              htmlFor="backup-file-input"
              className="mb-1.5 block text-sm font-medium text-[#111827]"
            >
              Pilih File Backup (.json)
            </label>
            <input
              id="backup-file-input"
              type="file"
              accept=".json,application/json"
              onChange={handleFileSelect}
              className="block min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-[#F8F9FB] px-3 py-2 text-sm text-[#111827] file:mr-3 file:rounded-md file:border-0 file:bg-[#5E48E8] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-[#4C37D6]"
            />
          </div>

          {fileError && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-lg border border-[#FED7AA] bg-[#FFF7ED] px-3.5 py-2.5 text-xs text-[#C2410C]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{fileError}</span>
            </div>
          )}

          {preview && (
            <div className="mt-4 space-y-3 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-4">
              <div className="flex items-start gap-2 text-xs text-[#B45309]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <div>
                  <p className="font-bold">Pratinjau File: {preview.fileName}</p>
                  {preview.exportedAt && (
                    <p className="mt-0.5">
                      Diekspor pada:{" "}
                      {formatDisplayDateTimeWIB(preview.exportedAt)}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                {TABLE_LABELS.map((t) => (
                  <div
                    key={t.key}
                    className="rounded bg-white px-2.5 py-1.5 text-[#111827]"
                  >
                    <span className="text-[#6B7280]">{t.label}: </span>
                    <strong className="tabular-nums">
                      {preview.counts[t.key]}
                    </strong>
                  </div>
                ))}
              </div>

              <label className="flex min-h-[44px] items-start gap-2.5 text-xs font-medium text-[#111827]">
                <input
                  type="checkbox"
                  checked={confirmOverwrite}
                  onChange={(e) => setConfirmOverwrite(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#D1D5DB] accent-[#C2410C]"
                />
                <span>
                  Saya paham bahwa seluruh data saat ini akan diganti dengan isi
                  file backup di atas.
                </span>
              </label>

              <button
                type="button"
                disabled={!confirmOverwrite || restoring}
                onClick={handleRestore}
                className="min-h-[44px] w-full rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-50"
              >
                {restoring
                  ? "Memulihkan Database..."
                  : "Pulihkan Data Sekarang"}
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
