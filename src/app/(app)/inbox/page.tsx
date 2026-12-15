"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BellRing,
  Check,
  CheckCircle2,
  Cpu,
  Pencil,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { useAppActions } from "@/components/AppShell";
import { OptionPicker } from "@/components/OptionPicker";
import { CategoryIcon } from "@/lib/category-icons";
import { fetchJsonCached, getCachedApi } from "@/lib/client-cache";
import { formatDisplayDateTimeWIB } from "@/lib/date";
import { formatSignedRupiah } from "@/lib/format";
import { CategoryDTO, TransactionDTO } from "@/lib/types";

interface InboxTransactionDTO extends TransactionDTO {
  rawText?: string | null;
}

export default function InboxPage() {
  const { openTransactionModal, refreshTick, triggerRefresh } = useAppActions();

  const [items, setItems] = useState<InboxTransactionDTO[]>([]);
  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [aiSuggestingId, setAiSuggestingId] = useState<string | null>(null);
  const [aiSuggestions, setAiSuggestions] = useState<
    Record<
      string,
      {
        categoryId: string;
        categoryName: string;
        reason: string;
        providerLabel: string;
      }
    >
  >({});

  const loadInbox = useCallback(async () => {
    const iUrl = "/api/inbox";
    const cUrl = "/api/categories?includeArchived=false";
    const aiUrl = "/api/ai/providers?statusOnly=true";
    const cachedI = getCachedApi<{ transactions?: InboxTransactionDTO[] }>(iUrl);
    const cachedC = getCachedApi<{ categories?: CategoryDTO[] }>(cUrl);
    const cachedAi = getCachedApi<{ aiAvailable?: boolean }>(aiUrl);
    if (cachedI) {
      setItems(cachedI.transactions ?? []);
      if (cachedC?.categories) setCategories(cachedC.categories);
      if (cachedAi) setAiAvailable(Boolean(cachedAi.aiAvailable));
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [iRes, cRes, aiRes] = await Promise.all([
        fetchJsonCached<{ transactions?: InboxTransactionDTO[]; error?: string }>(iUrl),
        fetchJsonCached<{ categories?: CategoryDTO[] }>(cUrl),
        fetchJsonCached<{ aiAvailable?: boolean }>(aiUrl),
      ]);

      if (!iRes.ok) {
        setError(iRes.data?.error || "Gagal memuat daftar inbox review.");
        return;
      }

      setItems(iRes.data?.transactions ?? []);
      setCategories(cRes.data?.categories ?? []);
      setAiAvailable(Boolean(aiRes.ok && aiRes.data?.aiAvailable));
    } catch {
      if (!cachedI) {
        setError("Tidak dapat terhubung ke server.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  async function handleAiSuggest(tx: InboxTransactionDTO) {
    if (!aiAvailable || aiSuggestingId) return;
    setAiSuggestingId(tx.id);
    setError(null);
    try {
      const res = await fetch("/api/ai/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task: "suggest_category",
          transactionId: tx.id,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "AI gagal menyarankan kategori.");
        return;
      }
      const s = json?.suggestion;
      if (s?.categoryId) {
        const providerLabel = json?.usedProvider
          ? `${json.usedProvider.providerName} (${json.usedProvider.modelId})`
          : "AI";
        setAiSuggestions((prev) => ({
          ...prev,
          [tx.id]: {
            categoryId: s.categoryId,
            categoryName: s.categoryName,
            reason: s.reason,
            providerLabel,
          },
        }));
      }
    } catch {
      setError("Gagal terhubung ke endpoint AI.");
    } finally {
      setAiSuggestingId(null);
    }
  }

  useEffect(() => {
    loadInbox();
  }, [loadInbox, refreshTick]);

  async function handleConfirm(tx: InboxTransactionDTO, categoryId: string | null) {
    setBusyId(tx.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/inbox/${tx.id}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categoryId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Gagal mengonfirmasi transaksi.");
        return;
      }
      const catName =
        categories.find((c) => c.id === categoryId)?.name ?? "Tanpa Kategori";
      setNotice(`"${tx.title}" dikonfirmasi ke kategori ${catName}.`);
      triggerRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDiscard(tx: InboxTransactionDTO) {
    const confirmed = window.confirm(
      `Tolak dan hapus transaksi "${tx.title}"? Saldo dompet ${tx.walletName} akan dikembalikan otomatis.`
    );
    if (!confirmed) return;

    setBusyId(tx.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/transactions/${tx.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Gagal menghapus transaksi.");
        return;
      }
      setNotice(
        `Transaksi "${tx.title}" dihapus dan saldo dompet telah dikembalikan.`
      );
      triggerRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
            Inbox Review Notifikasi
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Transaksi otomatis dari notifikasi bank dan e-Wallet menunggu
            konfirmasi kategori sekali tap.
          </p>
        </div>

        <Link
          href="/settings/notifications"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-semibold text-[#111827] hover:bg-[#F3F4F6]"
        >
          <BellRing className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span>Pengaturan &amp; Simulator</span>
        </Link>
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
            onClick={loadInbox}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#C2410C] bg-white px-3 py-1.5 text-xs font-semibold text-[#C2410C]"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Muat Ulang</span>
          </button>
        </div>
      )}

      {loading ? (
        <div
          role="status"
          className="rounded-xl border border-[#EAECF0] bg-white p-8 text-center text-sm text-[#6B7280]"
        >
          Memuat antrean notifikasi yang perlu direview...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-[#EAECF0] bg-white p-8 text-center">
          <div className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#F3F1FF] text-[#5E48E8]">
            <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-[#111827]">
            Inbox bersih, semua transaksi sudah dikonfirmasi
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#6B7280]">
            Notifikasi bank atau e-Wallet yang tertangkap otomatis akan muncul
            di sini untuk konfirmasi kategori sekali tap. Anda juga dapat
            menguji alurnya melalui Simulator Notifikasi.
          </p>
          <div className="mt-4 flex justify-center">
            <Link
              href="/settings/notifications"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#5E48E8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4C37D6]"
            >
              <BellRing className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Buka Simulator Notifikasi</span>
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((tx) => {
            const matchingCats = categories.filter((c) => c.type === tx.type);
            const quickCats = matchingCats.slice(0, 6);
            const isBusy = busyId === tx.id;

            return (
              <article
                key={tx.id}
                className="rounded-xl border border-[#EAECF0] bg-white p-5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-semibold text-[#B45309]">
                        Perlu Review
                      </span>
                      <span className="rounded-md bg-[#F3F4F6] px-2 py-0.5 text-[11px] font-semibold text-[#111827]">
                        {tx.walletName}
                      </span>
                      <span className="text-xs text-[#6B7280]">
                        {formatDisplayDateTimeWIB(tx.transactionDate)}
                      </span>
                    </div>

                    <h2 className="mt-2 text-base font-bold text-[#111827]">
                      {tx.title}
                    </h2>

                    {tx.rawText && (
                      <p className="mt-1.5 rounded-lg bg-[#F8F9FB] px-3 py-2 text-xs text-[#6B7280]">
                        Teks asli: &quot;{tx.rawText}&quot;
                      </p>
                    )}
                  </div>

                  <div className="shrink-0 sm:text-right">
                    <p
                      className={`text-xl font-bold tabular-nums ${
                        tx.type === "income"
                          ? "text-[#047857]"
                          : "text-[#C2410C]"
                      }`}
                    >
                      {formatSignedRupiah(tx.amount, tx.type)}
                    </p>
                    {tx.categoryName && (
                      <p className="mt-0.5 text-xs text-[#6B7280]">
                        Saran: {tx.categoryName}
                      </p>
                    )}
                  </div>
                </div>

                {/* 1-Tap Category Confirmation Chips */}
                <div className="mt-4 border-t border-[#F3F4F6] pt-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#6B7280]">
                      Konfirmasi Kategori Sekali Tap:
                    </p>
                    {aiAvailable && (
                      <button
                        type="button"
                        disabled={isBusy || aiSuggestingId === tx.id}
                        onClick={() => handleAiSuggest(tx)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#D9D4FA] bg-[#F3F1FF] px-2.5 py-1 text-xs font-semibold text-[#4C37D6] hover:bg-[#EAE6FF] disabled:opacity-60"
                      >
                        <Cpu className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>
                          {aiSuggestingId === tx.id
                            ? "Menganalisis..."
                            : "Saran Kategori AI"}
                        </span>
                      </button>
                    )}
                  </div>

                  {aiSuggestions[tx.id] && (
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2.5 text-xs text-[#047857]">
                      <div>
                        <p className="font-bold">
                          Saran AI: {aiSuggestions[tx.id].categoryName}
                        </p>
                        <p className="mt-0.5">
                          {aiSuggestions[tx.id].reason} (
                          {aiSuggestions[tx.id].providerLabel})
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleConfirm(tx, aiSuggestions[tx.id].categoryId)
                        }
                        className="min-h-[38px] shrink-0 rounded-lg bg-[#5E48E8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4C37D6]"
                      >
                        Terapkan Saran
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {quickCats.map((cat) => {
                      const isSuggested = tx.categoryId === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleConfirm(tx, cat.id)}
                          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                            isSuggested
                              ? "border-[#5E48E8] bg-[#5E48E8] text-white hover:bg-[#4C37D6]"
                              : "border-[#EAECF0] bg-[#F8F9FB] text-[#111827] hover:border-[#5E48E8] hover:bg-[#F3F1FF] hover:text-[#4C37D6]"
                          }`}
                        >
                          <CategoryIcon name={cat.icon} className="h-3.5 w-3.5" />
                          <span>{cat.name}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Secondary actions: Other category picker, quick confirm as-is, edit, discard */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {matchingCats.length > 6 && (
                        <div className="flex items-center gap-1.5">
                          <label
                            htmlFor={`cat-select-${tx.id}`}
                            className="sr-only"
                          >
                            Pilih kategori lain
                          </label>
                          <OptionPicker
                            id={`cat-select-${tx.id}`}
                            compact
                            disabled={isBusy}
                            value=""
                            placeholder="Kategori lain..."
                            title="Pilih Kategori Konfirmasi"
                            onChange={(val) => {
                              if (val) {
                                handleConfirm(tx, val);
                              }
                            }}
                            options={matchingCats.slice(6).map((cat) => ({
                              value: cat.id,
                              label: cat.name,
                              dotColor: cat.color,
                              iconName: cat.icon,
                            }))}
                          />
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleConfirm(tx, tx.categoryId)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#D9D4FA] bg-[#F3F1FF] px-3 py-1.5 text-xs font-semibold text-[#4C37D6] hover:bg-[#EAE6FF] disabled:opacity-60"
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                        <span>Konfirmasi</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          openTransactionModal({ editTransaction: tx })
                        }
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#F8F9FB]"
                      >
                        <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>Edit Detail</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDiscard(tx)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#FED7AA] bg-white px-3 py-1.5 text-xs font-semibold text-[#C2410C] hover:bg-[#FFF7ED]"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>Tolak</span>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
