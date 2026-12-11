"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Pencil,
  RefreshCw,
  ShieldAlert,
  X,
} from "lucide-react";
import { useAppActions } from "@/components/AppShell";
import { CategoryIcon } from "@/lib/category-icons";
import { fetchJsonCached, getCachedApi } from "@/lib/client-cache";
import { formatMonthInputWIB } from "@/lib/date";
import { formatRupiah } from "@/lib/format";
import { BudgetItemDTO, BudgetsResponseDTO } from "@/lib/types";

export default function BudgetsPage() {
  const { refreshTick, triggerRefresh } = useAppActions();

  const [monthKey, setMonthKey] = useState<string>(() => formatMonthInputWIB());
  const [data, setData] = useState<BudgetsResponseDTO | null>(() =>
    getCachedApi<BudgetsResponseDTO>(`/api/budgets?month=${encodeURIComponent(formatMonthInputWIB())}`)
  );
  const [loading, setLoading] = useState<boolean>(() => !data);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Edit Budget Modal
  const [editingItem, setEditingItem] = useState<BudgetItemDTO | null>(null);
  const [budgetInput, setBudgetInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadBudgets = useCallback(async () => {
    const url = `/api/budgets?month=${encodeURIComponent(monthKey)}`;
    const cached = getCachedApi<BudgetsResponseDTO>(url);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await fetchJsonCached<BudgetsResponseDTO & { error?: string }>(url);
      if (!res.ok) {
        setError(res.data?.error || "Gagal memuat data anggaran.");
        return;
      }
      setData(res.data);
    } catch {
      if (!cached) {
        setError("Tidak dapat terhubung ke server.");
      }
    } finally {
      setLoading(false);
    }
  }, [monthKey]);

  useEffect(() => {
    loadBudgets();
  }, [loadBudgets, refreshTick]);

  useEffect(() => {
    if (!editingItem) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setEditingItem(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingItem]);

  function openEditModal(item: BudgetItemDTO) {
    setEditingItem(item);
    setBudgetInput(item.monthlyBudget ? String(item.monthlyBudget) : "");
    setFormError(null);
  }

  async function saveBudgetValue(categoryId: string, value: number | null) {
    setSaving(true);
    setFormError(null);
    try {
      const res = await fetch("/api/budgets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId,
          monthlyBudget: value,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json?.error || "Gagal menyimpan anggaran.");
        return;
      }
      setEditingItem(null);
      setNotice(json?.message || "Anggaran bulanan berhasil disimpan.");
      triggerRefresh();
    } catch {
      setFormError("Gagal terhubung ke server.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingItem) return;

    const trimmed = budgetInput.trim();
    if (!trimmed) {
      await saveBudgetValue(editingItem.categoryId, null);
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setFormError("Nominal anggaran harus lebih besar dari 0.");
      return;
    }

    await saveBudgetValue(editingItem.categoryId, parsed);
  }

  const budgetedItems = data?.items.filter((i) => i.monthlyBudget !== null) ?? [];
  const unbudgetedItems =
    data?.items.filter((i) => i.monthlyBudget === null) ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
            Anggaran Bulanan
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Tetapkan batas pengeluaran per kategori dan pantau pemakaian bulan
            berjalan (WIB).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="budget-month"
            className="text-xs font-semibold text-[#6B7280]"
          >
            Bulan (WIB)
          </label>
          <input
            id="budget-month"
            type="month"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value || formatMonthInputWIB())}
            className="min-h-[44px] rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm font-medium text-[#111827]"
          />
        </div>
      </div>

      {/* Notices & Errors */}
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
            onClick={loadBudgets}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#C2410C] bg-white px-3 py-1.5 text-xs font-semibold text-[#C2410C]"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Muat Ulang</span>
          </button>
        </div>
      )}

      {loading && !data ? (
        <div
          role="status"
          className="rounded-xl border border-[#EAECF0] bg-white p-8 text-center text-sm text-[#6B7280]"
        >
          Memuat pemakaian anggaran bulan ini...
        </div>
      ) : data ? (
        <>
          {/* Summary Strip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-[#EAECF0] bg-white p-5">
              <p className="text-xs font-semibold text-[#6B7280]">
                Total Anggaran ({data.monthLabel})
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-[#111827]">
                {formatRupiah(data.totalBudget)}
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">
                {budgetedItems.length} kategori memiliki batas bulanan
              </p>
            </div>

            <div className="rounded-xl border border-[#EAECF0] bg-white p-5">
              <p className="text-xs font-semibold text-[#6B7280]">
                Terpakai dari Kategori Beranggaran
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-[#111827]">
                {formatRupiah(data.totalSpentBudgeted)}
              </p>
              <p className="mt-1 text-xs tabular-nums text-[#6B7280]">
                {data.totalBudget > 0
                  ? `${Math.round((data.totalSpentBudgeted / data.totalBudget) * 100)}% dari total batas`
                  : "Belum ada batas anggaran aktif"}
              </p>
            </div>

            <div className="rounded-xl border border-[#EAECF0] bg-white p-5">
              <p className="text-xs font-semibold text-[#6B7280]">
                Status Kategori Beranggaran
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2 text-xs font-semibold">
                <span className="rounded-md bg-[#ECFDF5] px-2.5 py-1 text-[#047857]">
                  Aman: {data.safeCount}
                </span>
                <span className="rounded-md bg-[#FFFBEB] px-2.5 py-1 text-[#B45309]">
                  Waspada: {data.warningCount}
                </span>
                <span className="rounded-md bg-[#FFF7ED] px-2.5 py-1 text-[#C2410C]">
                  Melebihi: {data.overCount}
                </span>
              </div>
              <p className="mt-2 text-xs text-[#6B7280]">
                Hijau &lt;80%, Kuning 80-99%, Merah &gt;=100%
              </p>
            </div>
          </div>

          {/* Active Budgets Section */}
          <section aria-labelledby="active-budgets-heading" className="space-y-3">
            <h2
              id="active-budgets-heading"
              className="text-base font-bold text-[#111827]"
            >
              Kategori dengan Batas Anggaran ({budgetedItems.length})
            </h2>

            {budgetedItems.length === 0 ? (
              <div className="rounded-xl border border-[#EAECF0] bg-white p-6 text-center">
                <p className="text-sm font-semibold text-[#111827]">
                  Belum ada batas anggaran yang ditetapkan
                </p>
                <p className="mt-1 text-xs text-[#6B7280]">
                  Pilih salah satu kategori pengeluaran di bawah dan klik
                  &quot;Atur Batas&quot; untuk mulai memantau pengeluaran bulanan.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {budgetedItems.map((item) => {
                  const pct = item.percentage ?? 0;
                  const barWidth = Math.min(100, Math.max(0, pct));

                  const statusStyles =
                    item.status === "over"
                      ? {
                          bar: "bg-[#EF4444]",
                          badge: "border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]",
                          label: "Melebihi Batas",
                          Icon: ShieldAlert,
                        }
                      : item.status === "warning"
                      ? {
                          bar: "bg-[#F59E0B]",
                          badge: "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]",
                          label: "Waspada",
                          Icon: AlertTriangle,
                        }
                      : {
                          bar: "bg-[#10B981]",
                          badge: "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
                          label: "Aman",
                          Icon: CheckCircle2,
                        };

                  const StatusIcon = statusStyles.Icon;

                  return (
                    <article
                      key={item.categoryId}
                      className="rounded-xl border border-[#EAECF0] bg-white p-4 sm:p-5"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-white"
                            style={{ backgroundColor: item.color }}
                          >
                            <CategoryIcon name={item.icon} className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="truncate text-sm font-bold text-[#111827]">
                                {item.name}
                              </h3>
                              <span
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusStyles.badge}`}
                              >
                                <StatusIcon
                                  className="h-3 w-3"
                                  strokeWidth={2}
                                  aria-hidden="true"
                                />
                                {statusStyles.label} ({Math.round(pct)}%)
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs tabular-nums text-[#6B7280]">
                              Terpakai{" "}
                              <strong className="text-[#111827]">
                                {formatRupiah(item.spent)}
                              </strong>{" "}
                              dari batas {formatRupiah(item.monthlyBudget)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-3 sm:justify-end">
                          <div className="text-left sm:text-right">
                            {item.status === "over" ? (
                              <p className="text-xs font-bold tabular-nums text-[#C2410C]">
                                Lebih {formatRupiah(item.overAmount)}
                              </p>
                            ) : (
                              <p className="text-xs font-semibold tabular-nums text-[#047857]">
                                Sisa {formatRupiah(item.remaining ?? 0)}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#F8F9FB]"
                          >
                            <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>Ubah</span>
                          </button>
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div
                        className="mt-3.5 h-2.5 w-full overflow-hidden rounded-full bg-[#F3F4F6]"
                        role="progressbar"
                        aria-valuenow={Math.round(pct)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`Pemakaian anggaran ${item.name} ${Math.round(pct)} persen`}
                      >
                        <div
                          className={`h-full rounded-full transition-all ${statusStyles.bar}`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Categories without budget yet */}
          {unbudgetedItems.length > 0 && (
            <section aria-labelledby="unset-budgets-heading" className="space-y-3">
              <h2
                id="unset-budgets-heading"
                className="text-base font-bold text-[#111827]"
              >
                Kategori Pengeluaran Tanpa Batas ({unbudgetedItems.length})
              </h2>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {unbudgetedItems.map((item) => (
                  <article
                    key={item.categoryId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#EAECF0] bg-white p-4"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white"
                        style={{ backgroundColor: item.color }}
                      >
                        <CategoryIcon name={item.icon} className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#111827]">
                          {item.name}
                        </p>
                        <p className="text-xs tabular-nums text-[#6B7280]">
                          Terpakai: {formatRupiah(item.spent)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="min-h-[40px] shrink-0 rounded-lg border border-[#D9D4FA] bg-[#F3F1FF] px-3 py-1.5 text-xs font-semibold text-[#4C37D6] hover:bg-[#EAE6FF]"
                    >
                      Atur Batas
                    </button>
                  </article>
                ))}
              </div>
            </section>
          )}
        </>
      ) : null}

      {/* Modal Edit Anggaran */}
      {editingItem && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#111827]/50 sm:items-center sm:p-4"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingItem(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="budget-modal-title"
            className="w-full max-w-md rounded-t-2xl border border-[#EAECF0] bg-white shadow-xl sm:rounded-xl"
          >
            <div className="flex items-center justify-between border-b border-[#F3F4F6] px-5 py-4">
              <div>
                <h2
                  id="budget-modal-title"
                  className="text-lg font-bold text-[#111827]"
                >
                  Atur Anggaran: {editingItem.name}
                </h2>
                <p className="text-xs text-[#6B7280]">
                  Pengeluaran bulan ini: {formatRupiah(editingItem.spent)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                aria-label="Tutup dialog"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-5" noValidate>
              <div>
                <label
                  htmlFor="budget-amount"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Batas Pengeluaran Bulanan (Rp)
                </label>
                <input
                  id="budget-amount"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="any"
                  value={budgetInput}
                  onChange={(e) => setBudgetInput(e.target.value)}
                  placeholder="Contoh: 1500000"
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-base font-semibold tabular-nums text-[#111827]"
                />
                <p className="mt-1 text-xs text-[#6B7280]">
                  Kosongkan kolom untuk menghapus batas anggaran kategori ini.
                </p>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-[#FED7AA] bg-[#FFF7ED] px-3 py-2 text-xs text-[#C2410C]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F3F4F6] pt-4">
                {editingItem.monthlyBudget !== null ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => saveBudgetValue(editingItem.categoryId, null)}
                    className="min-h-[44px] rounded-lg border border-[#FED7AA] bg-white px-3.5 py-2 text-xs font-semibold text-[#C2410C] hover:bg-[#FFF7ED] disabled:opacity-60"
                  >
                    Hapus Batas
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingItem(null)}
                    className="min-h-[44px] rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-semibold text-[#111827] hover:bg-[#F3F4F6]"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-[44px] rounded-lg bg-[#5E48E8] px-5 py-2 text-sm font-semibold text-white hover:bg-[#4C37D6] disabled:opacity-60"
                  >
                    {saving ? "Menyimpan..." : "Simpan Batas"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
