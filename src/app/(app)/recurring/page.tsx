"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { useAppActions } from "@/components/AppShell";
import { CategoryIcon } from "@/lib/category-icons";
import { fetchJsonCached, getCachedApi } from "@/lib/client-cache";
import {
  formatDateInputWIB,
  formatDisplayDateWIB,
} from "@/lib/date";
import { formatRupiah, formatSignedRupiah } from "@/lib/format";
import {
  CategoryDTO,
  RecurringFrequency,
  RecurringTransactionDTO,
  WalletDTO,
} from "@/lib/types";

const FREQUENCY_LABELS: Record<RecurringFrequency, string> = {
  daily: "Harian",
  weekly: "Mingguan",
  monthly: "Bulanan",
  yearly: "Tahunan",
};

export default function RecurringPage() {
  const { refreshTick, triggerRefresh } = useAppActions();

  const [items, setItems] = useState<RecurringTransactionDTO[]>([]);
  const [dueCount, setDueCount] = useState(0);
  const [wallets, setWallets] = useState<WalletDTO[]>([]);
  const [categories, setCategories] = useState<CategoryDTO[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] =
    useState<RecurringTransactionDTO | null>(null);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<"income" | "expense">("expense");
  const [amount, setAmount] = useState("");
  const [walletId, setWalletId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [frequency, setFrequency] = useState<RecurringFrequency>("monthly");
  const [nextRunDate, setNextRunDate] = useState(() => formatDateInputWIB());
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    const rUrl = "/api/recurring";
    const wUrl = "/api/wallets?includeArchived=false";
    const cUrl = "/api/categories?includeArchived=false";
    const cachedR = getCachedApi<{ recurring?: RecurringTransactionDTO[]; dueCount?: number }>(rUrl);
    const cachedW = getCachedApi<{ wallets?: WalletDTO[] }>(wUrl);
    const cachedC = getCachedApi<{ categories?: CategoryDTO[] }>(cUrl);
    if (cachedR) {
      setItems(cachedR.recurring ?? []);
      setDueCount(cachedR.dueCount ?? 0);
      if (cachedW?.wallets) setWallets(cachedW.wallets);
      if (cachedC?.categories) setCategories(cachedC.categories);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [rRes, wRes, cRes] = await Promise.all([
        fetchJsonCached<{ recurring?: RecurringTransactionDTO[]; dueCount?: number; error?: string }>(rUrl),
        fetchJsonCached<{ wallets?: WalletDTO[] }>(wUrl),
        fetchJsonCached<{ categories?: CategoryDTO[] }>(cUrl),
      ]);

      if (!rRes.ok) {
        setError(rRes.data?.error || "Gagal memuat jadwal transaksi berulang.");
        return;
      }

      setItems(rRes.data?.recurring ?? []);
      setDueCount(rRes.data?.dueCount ?? 0);
      setWallets(wRes.data?.wallets ?? []);
      setCategories(cRes.data?.categories ?? []);
    } catch {
      if (!cachedR) {
        setError("Tidak dapat terhubung ke server.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTick]);

  useEffect(() => {
    if (!modalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setModalOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen]);

  const matchingCategories = useMemo(
    () => categories.filter((c) => c.type === type),
    [categories, type]
  );

  useEffect(() => {
    if (!modalOpen) return;
    if (categoryId && matchingCategories.some((c) => c.id === categoryId)) {
      return;
    }
    setCategoryId(matchingCategories[0]?.id ?? "");
  }, [type, matchingCategories, categoryId, modalOpen]);

  const activeCount = useMemo(
    () => items.filter((r) => r.isActive).length,
    [items]
  );

  const estimatedMonthlyExpense = useMemo(() => {
    return items
      .filter((r) => r.isActive && r.type === "expense")
      .reduce((sum, r) => {
        if (r.frequency === "daily") return sum + r.amount * 30;
        if (r.frequency === "weekly") return sum + r.amount * 4.33;
        if (r.frequency === "monthly") return sum + r.amount;
        return sum + r.amount / 12;
      }, 0);
  }, [items]);

  function openCreateModal() {
    setEditingItem(null);
    setTitle("");
    setType("expense");
    setAmount("");
    setWalletId(wallets[0]?.id ?? "");
    const firstExp = categories.find((c) => c.type === "expense");
    setCategoryId(firstExp?.id ?? "");
    setFrequency("monthly");
    setNextRunDate(formatDateInputWIB());
    setIsActive(true);
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(item: RecurringTransactionDTO) {
    setEditingItem(item);
    setTitle(item.title);
    setType(item.type);
    setAmount(String(item.amount));
    setWalletId(item.walletId);
    setCategoryId(item.categoryId ?? "");
    setFrequency(item.frequency);
    setNextRunDate(formatDateInputWIB(item.nextRunDate));
    setIsActive(item.isActive);
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);

    if (!title.trim()) {
      setFormError("Judul jadwal rutin wajib diisi.");
      return;
    }
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError("Nominal harus lebih besar dari 0.");
      return;
    }
    if (!walletId) {
      setFormError("Dompet wajib dipilih.");
      return;
    }

    setSaving(true);
    try {
      const url = editingItem
        ? `/api/recurring/${editingItem.id}`
        : "/api/recurring";
      const method = editingItem ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          type,
          amount: amt,
          walletId,
          categoryId: categoryId || null,
          frequency,
          nextRunDate,
          isActive,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json?.error || "Gagal menyimpan jadwal berulang.");
        return;
      }

      setModalOpen(false);
      setNotice(
        editingItem
          ? `Jadwal "${title.trim()}" berhasil diperbarui.`
          : `Jadwal "${title.trim()}" berhasil ditambahkan.`
      );
      triggerRefresh();
    } catch {
      setFormError("Gagal terhubung ke server.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(item: RecurringTransactionDTO) {
    setNotice(null);
    try {
      const res = await fetch(`/api/recurring/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      if (!res.ok) {
        const json = await res.json();
        setError(json?.error || "Gagal mengubah status jadwal.");
        return;
      }
      setNotice(
        !item.isActive
          ? `Jadwal "${item.title}" diaktifkan kembali.`
          : `Jadwal "${item.title}" dijeda.`
      );
      triggerRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
    }
  }

  async function handleDelete(item: RecurringTransactionDTO) {
    const confirmed = window.confirm(
      `Hapus jadwal berulang "${item.title}"? Transaksi yang sudah tercatat sebelumnya tetap tersimpan.`
    );
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/recurring/${item.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Gagal menghapus jadwal.");
        return;
      }
      setNotice(json?.message || "Jadwal berhasil dihapus.");
      triggerRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
    }
  }

  async function handleProcessDue(onlyId?: string) {
    setProcessing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/recurring/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(onlyId ? { id: onlyId } : {}),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Gagal memproses jadwal jatuh tempo.");
        return;
      }
      setNotice(json?.message || "Pemrosesan jadwal selesai.");
      triggerRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
            Transaksi Berulang
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Jadwalkan tagihan atau pemasukan rutin harian, mingguan, bulanan,
            hingga tahunan dengan proteksi anti-duplikasi.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={processing}
            onClick={() => handleProcessDue()}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#D9D4FA] bg-[#F3F1FF] px-4 py-2 text-sm font-semibold text-[#4C37D6] hover:bg-[#EAE6FF] disabled:opacity-60"
          >
            <Play className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>
              {processing
                ? "Memproses..."
                : `Proses Jatuh Tempo${dueCount > 0 ? ` (${dueCount})` : ""}`}
            </span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#5E48E8] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#4C37D6] active:bg-[#3F2BC2]"
          >
            <Plus className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
            <span>Tambah Jadwal</span>
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[#EAECF0] bg-white p-5">
          <p className="text-xs font-semibold text-[#6B7280]">Jadwal Aktif</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-[#111827]">
            {activeCount}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            dari total {items.length} jadwal tersimpan
          </p>
        </div>

        <div className="rounded-xl border border-[#EAECF0] bg-white p-5">
          <p className="text-xs font-semibold text-[#6B7280]">
            Estimasi Tagihan Rutin / Bulan
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-[#C2410C]">
            {formatRupiah(estimatedMonthlyExpense)}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            Rata-rata pengeluaran rutin aktif
          </p>
        </div>

        <div className="rounded-xl border border-[#EAECF0] bg-white p-5">
          <p className="text-xs font-semibold text-[#6B7280]">
            Jatuh Tempo Hari Ini (WIB)
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-[#B45309]">
            {dueCount}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            Otomatis tereksekusi sekali per periode
          </p>
        </div>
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
            onClick={loadData}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#C2410C] bg-white px-3 py-1.5 text-xs font-semibold text-[#C2410C]"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Muat Ulang</span>
          </button>
        </div>
      )}

      {/* List */}
      {loading ? (
        <div
          role="status"
          className="rounded-xl border border-[#EAECF0] bg-white p-8 text-center text-sm text-[#6B7280]"
        >
          Memuat jadwal transaksi berulang...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-[#EAECF0] bg-white p-8 text-center">
          <p className="text-sm font-semibold text-[#111827]">
            Belum ada jadwal transaksi berulang
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            Tambahkan tagihan rutin seperti internet, kos, langganan, atau gaji
            bulanan agar tercatat otomatis.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#5E48E8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4C37D6]"
          >
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span>Tambah Jadwal Pertama</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <article
              key={item.id}
              className={`rounded-xl border p-5 ${
                item.isActive
                  ? "border-[#EAECF0] bg-white"
                  : "border-[#EAECF0] bg-[#F8F9FB]"
              }`}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                      item.type === "income"
                        ? "bg-[#ECFDF5] text-[#047857]"
                        : "bg-[#FFF7ED] text-[#C2410C]"
                    }`}
                  >
                    <CategoryIcon name={item.categoryIcon} className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-[#111827]">
                        {item.title}
                      </h2>
                      <span className="rounded-md border border-[#EAECF0] bg-[#F8F9FB] px-2 py-0.5 text-[11px] font-semibold text-[#111827]">
                        {FREQUENCY_LABELS[item.frequency]}
                      </span>
                      {!item.isActive && (
                        <span className="rounded-md border border-[#D1D5DB] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#6B7280]">
                          Dijeda
                        </span>
                      )}
                      {item.isDueToday && (
                        <span className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-semibold text-[#B45309]">
                          Jatuh Tempo
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[#6B7280]">
                      {item.categoryName ?? "Tanpa Kategori"} | Dompet:{" "}
                      {item.walletName}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-[#6B7280]">
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        Jadwal berikutnya: {formatDisplayDateWIB(item.nextRunDate)}
                      </span>
                      {item.lastProcessedKey && (
                        <span>Terakhir diproses: {item.lastProcessedKey}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="sm:text-right">
                  <p
                    className={`text-lg font-bold tabular-nums ${
                      item.type === "income"
                        ? "text-[#047857]"
                        : "text-[#C2410C]"
                    }`}
                  >
                    {formatSignedRupiah(item.amount, item.type)}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-[#F3F4F6] pt-4">
                {item.isDueToday && (
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => handleProcessDue(item.id)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#5E48E8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4C37D6] disabled:opacity-60"
                  >
                    <Play className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Jalankan Sekarang</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleToggleActive(item)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#F8F9FB]"
                >
                  {item.isActive ? (
                    <>
                      <Pause className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Jeda</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Aktifkan</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => openEditModal(item)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#F8F9FB]"
                >
                  <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Edit</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDelete(item)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#FED7AA] bg-white px-3 py-1.5 text-xs font-semibold text-[#C2410C] hover:bg-[#FFF7ED]"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Hapus</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Modal Tambah / Edit Jadwal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#111827]/50 sm:items-center sm:p-4"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rec-modal-title"
            className="flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-2xl border border-[#EAECF0] bg-white shadow-xl sm:rounded-xl"
          >
            <div className="flex items-center justify-between border-b border-[#F3F4F6] px-5 py-4">
              <h2
                id="rec-modal-title"
                className="text-lg font-bold text-[#111827]"
              >
                {editingItem
                  ? "Edit Jadwal Berulang"
                  : "Tambah Jadwal Berulang"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup dialog"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleSave}
              className="flex-1 space-y-4 overflow-y-auto p-5"
              noValidate
            >
              <div>
                <label
                  htmlFor="rec-title"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Judul Tagihan / Jadwal
                </label>
                <input
                  id="rec-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Tagihan WiFi, Kos Bulanan, Gaji"
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm text-[#111827]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="rec-type"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    Jenis
                  </label>
                  <select
                    id="rec-type"
                    value={type}
                    onChange={(e) =>
                      setType(e.target.value as "income" | "expense")
                    }
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                  >
                    <option value="expense">Pengeluaran</option>
                    <option value="income">Pemasukan</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="rec-freq"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    Frekuensi
                  </label>
                  <select
                    id="rec-freq"
                    value={frequency}
                    onChange={(e) =>
                      setFrequency(e.target.value as RecurringFrequency)
                    }
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                  >
                    <option value="daily">Harian</option>
                    <option value="weekly">Mingguan</option>
                    <option value="monthly">Bulanan</option>
                    <option value="yearly">Tahunan</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="rec-amount"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Nominal (Rp)
                </label>
                <input
                  id="rec-amount"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Contoh: 350000"
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-base font-semibold tabular-nums text-[#111827]"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="rec-wallet"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    Dompet
                  </label>
                  <select
                    id="rec-wallet"
                    value={walletId}
                    onChange={(e) => setWalletId(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="rec-category"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    Kategori
                  </label>
                  <select
                    id="rec-category"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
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

              <div>
                <label
                  htmlFor="rec-next-date"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Tanggal Eksekusi Berikutnya (WIB)
                </label>
                <input
                  id="rec-next-date"
                  type="date"
                  value={nextRunDate}
                  onChange={(e) => setNextRunDate(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827]"
                />
              </div>

              <label className="flex min-h-[44px] items-center gap-2.5 text-sm text-[#111827]">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-[#D1D5DB] accent-[#5E48E8]"
                />
                <span>Jadwal aktif (otomatis diproses saat jatuh tempo)</span>
              </label>

              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-[#FED7AA] bg-[#FFF7ED] px-3 py-2 text-xs text-[#C2410C]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-[#F3F4F6] pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-semibold text-[#111827] hover:bg-[#F3F4F6]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] rounded-lg bg-[#5E48E8] px-5 py-2 text-sm font-semibold text-white hover:bg-[#4C37D6] disabled:opacity-60"
                >
                  {saving ? "Menyimpan..." : "Simpan Jadwal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
