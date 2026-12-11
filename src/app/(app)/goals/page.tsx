"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowDownUp,
  CalendarClock,
  CheckCircle2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { useAppActions } from "@/components/AppShell";
import {
  CATEGORY_COLOR_SWATCHES,
  CategoryIcon,
} from "@/lib/category-icons";
import { fetchJsonCached, getCachedApi } from "@/lib/client-cache";
import {
  formatDateInputWIB,
  formatDisplayDateWIB,
} from "@/lib/date";
import { formatRupiah } from "@/lib/format";
import { SavingsGoalDTO, WalletDTO } from "@/lib/types";

interface GoalsSummary {
  totalTarget: number;
  totalAllocated: number;
  totalRemaining: number;
}

const GOAL_ICON_OPTIONS = [
  { key: "shield", label: "Dana Darurat" },
  { key: "home", label: "Rumah" },
  { key: "plane", label: "Liburan" },
  { key: "graduation-cap", label: "Pendidikan" },
  { key: "car", label: "Kendaraan" },
  { key: "laptop", label: "Perangkat" },
  { key: "gift", label: "Hadiah" },
  { key: "wallet", label: "Tabungan" },
];

export default function GoalsPage() {
  const { refreshTick, triggerRefresh } = useAppActions();

  const [goals, setGoals] = useState<SavingsGoalDTO[]>([]);
  const [summary, setSummary] = useState<GoalsSummary>({
    totalTarget: 0,
    totalAllocated: 0,
    totalRemaining: 0,
  });
  const [wallets, setWallets] = useState<WalletDTO[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create / Edit Goal Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoalDTO | null>(null);
  const [name, setName] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [currentAmount, setCurrentAmount] = useState("0");
  const [walletId, setWalletId] = useState("");
  const [deadline, setDeadline] = useState("");
  const [icon, setIcon] = useState("shield");
  const [color, setColor] = useState("#5E48E8");
  const [formError, setFormError] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);

  // Contribute / Withdraw Modal
  const [allocGoal, setAllocGoal] = useState<SavingsGoalDTO | null>(null);
  const [allocMode, setAllocMode] = useState<"add" | "withdraw">("add");
  const [allocAmount, setAllocAmount] = useState("");
  const [allocError, setAllocError] = useState<string | null>(null);
  const [savingAlloc, setSavingAlloc] = useState(false);

  const loadData = useCallback(async () => {
    const gUrl = "/api/goals";
    const wUrl = "/api/wallets?includeArchived=false";
    const cachedG = getCachedApi<{ goals?: SavingsGoalDTO[]; summary?: GoalsSummary }>(gUrl);
    const cachedW = getCachedApi<{ wallets?: WalletDTO[] }>(wUrl);
    if (cachedG) {
      setGoals(cachedG.goals ?? []);
      if (cachedG.summary) setSummary(cachedG.summary);
      if (cachedW?.wallets) setWallets(cachedW.wallets);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [gRes, wRes] = await Promise.all([
        fetchJsonCached<{ goals?: SavingsGoalDTO[]; summary?: GoalsSummary; error?: string }>(gUrl),
        fetchJsonCached<{ wallets?: WalletDTO[] }>(wUrl),
      ]);

      if (!gRes.ok) {
        setError(gRes.data?.error || "Gagal memuat daftar target tabungan.");
        return;
      }

      setGoals(gRes.data?.goals ?? []);
      setSummary(
        gRes.data?.summary ?? {
          totalTarget: 0,
          totalAllocated: 0,
          totalRemaining: 0,
        }
      );
      setWallets(wRes.data?.wallets ?? []);
    } catch {
      if (!cachedG) {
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
    if (!formOpen && !allocGoal) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setFormOpen(false);
        setAllocGoal(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [formOpen, allocGoal]);

  function openCreateModal() {
    setEditingGoal(null);
    setName("");
    setTargetAmount("");
    setCurrentAmount("0");
    setWalletId("");
    setDeadline("");
    setIcon("shield");
    setColor("#5E48E8");
    setFormError(null);
    setFormOpen(true);
  }

  function openEditModal(goal: SavingsGoalDTO) {
    setEditingGoal(goal);
    setName(goal.name);
    setTargetAmount(String(goal.targetAmount));
    setCurrentAmount(String(goal.currentAmount));
    setWalletId(goal.walletId ?? "");
    setDeadline(goal.deadline ? formatDateInputWIB(goal.deadline) : "");
    setIcon(goal.icon);
    setColor(goal.color);
    setFormError(null);
    setFormOpen(true);
  }

  function openAllocModal(goal: SavingsGoalDTO) {
    setAllocGoal(goal);
    setAllocMode("add");
    setAllocAmount("");
    setAllocError(null);
  }

  async function handleSaveGoal(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);

    if (!name.trim()) {
      setFormError("Nama target tabungan wajib diisi.");
      return;
    }

    const target = Number(targetAmount);
    const current = Number(currentAmount || 0);

    if (!Number.isFinite(target) || target <= 0) {
      setFormError("Target dana harus lebih besar dari 0.");
      return;
    }

    if (!Number.isFinite(current) || current < 0) {
      setFormError("Dana terkumpul tidak boleh negatif.");
      return;
    }

    setSavingForm(true);
    try {
      const url = editingGoal ? `/api/goals/${editingGoal.id}` : "/api/goals";
      const method = editingGoal ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          targetAmount: target,
          currentAmount: current,
          walletId: walletId || null,
          deadline: deadline || null,
          icon,
          color,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json?.error || "Gagal menyimpan target tabungan.");
        return;
      }

      setFormOpen(false);
      setNotice(
        editingGoal
          ? `Target "${name.trim()}" berhasil diperbarui.`
          : `Target "${name.trim()}" berhasil dibuat.`
      );
      triggerRefresh();
    } catch {
      setFormError("Gagal terhubung ke server.");
    } finally {
      setSavingForm(false);
    }
  }

  async function handleAllocSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!allocGoal) return;
    setAllocError(null);

    const num = Number(allocAmount);
    if (!Number.isFinite(num) || num <= 0) {
      setAllocError("Masukkan nominal lebih besar dari 0.");
      return;
    }

    const delta = allocMode === "add" ? num : -num;
    setSavingAlloc(true);
    try {
      const res = await fetch(`/api/goals/${allocGoal.id}/contribute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ delta }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAllocError(json?.error || "Gagal memperbarui alokasi dana.");
        return;
      }

      setAllocGoal(null);
      setNotice(json?.message || "Alokasi target tabungan diperbarui.");
      triggerRefresh();
    } catch {
      setAllocError("Gagal terhubung ke server.");
    } finally {
      setSavingAlloc(false);
    }
  }

  async function handleDelete(goal: SavingsGoalDTO) {
    const confirmed = window.confirm(
      `Hapus target tabungan "${goal.name}"? Dana yang sebelumnya dialokasikan akan kembali terhitung sebagai Saldo Bebas Pakai di Dashboard.`
    );
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/goals/${goal.id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Gagal menghapus target tabungan.");
        return;
      }
      setNotice(json?.message || "Target tabungan berhasil dihapus.");
      triggerRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
            Target Tabungan
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Alokasikan dana untuk tujuan keuangan dan tautkan ke dompet tertentu
            agar Saldo Bebas Pakai di Dashboard tetap akurat.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#5E48E8] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#4C37D6] active:bg-[#3F2BC2]"
        >
          <Plus className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
          <span>Tambah Target</span>
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[#EAECF0] bg-white p-5">
          <p className="text-xs font-semibold text-[#6B7280]">
            Total Dana Dialokasikan
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-[#047857]">
            {formatRupiah(summary.totalAllocated)}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            Dari {goals.length} target tabungan aktif
          </p>
        </div>

        <div className="rounded-xl border border-[#EAECF0] bg-white p-5">
          <p className="text-xs font-semibold text-[#6B7280]">
            Total Target Keseluruhan
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-[#111827]">
            {formatRupiah(summary.totalTarget)}
          </p>
          <p className="mt-1 text-xs tabular-nums text-[#6B7280]">
            {summary.totalTarget > 0
              ? `Tercapai ${Math.round((summary.totalAllocated / summary.totalTarget) * 100)}%`
              : "Belum ada target"}
          </p>
        </div>

        <div className="rounded-xl border border-[#EAECF0] bg-white p-5">
          <p className="text-xs font-semibold text-[#6B7280]">
            Kekurangan Target
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-[#111827]">
            {formatRupiah(summary.totalRemaining)}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            Sisa dana yang masih perlu dikumpulkan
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

      {/* Goals Grid */}
      {loading ? (
        <div
          role="status"
          className="rounded-xl border border-[#EAECF0] bg-white p-8 text-center text-sm text-[#6B7280]"
        >
          Memuat daftar target tabungan...
        </div>
      ) : goals.length === 0 ? (
        <div className="rounded-xl border border-[#EAECF0] bg-white p-8 text-center">
          <p className="text-sm font-semibold text-[#111827]">
            Belum ada target tabungan
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            Buat target seperti Dana Darurat, DP Rumah, atau Liburan dan tautkan
            ke dompet penyimpanan Anda.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#5E48E8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4C37D6]"
          >
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span>Buat Target Pertama</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {goals.map((goal) => {
            const isComplete = goal.currentAmount >= goal.targetAmount;
            return (
              <article
                key={goal.id}
                className="flex flex-col justify-between rounded-xl border border-[#EAECF0] bg-white p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-white"
                        style={{ backgroundColor: goal.color }}
                      >
                        <CategoryIcon name={goal.icon} className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="truncate text-base font-bold text-[#111827]">
                          {goal.name}
                        </h2>
                        <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-[#6B7280]">
                          <Wallet className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>
                            {goal.walletName
                              ? `Dompet: ${goal.walletName}`
                              : "Alokasi Umum (Semua Dompet)"}
                          </span>
                        </p>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 rounded-md border px-2 py-0.5 text-xs font-bold tabular-nums ${
                        isComplete
                          ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                          : "border-[#EAECF0] bg-[#F8F9FB] text-[#111827]"
                      }`}
                    >
                      {goal.percentage}%
                    </span>
                  </div>

                  <div className="mt-4 flex items-baseline justify-between gap-2">
                    <p className="text-2xl font-bold tabular-nums text-[#111827]">
                      {formatRupiah(goal.currentAmount)}
                    </p>
                    <p className="text-xs font-medium tabular-nums text-[#6B7280]">
                      Target {formatRupiah(goal.targetAmount)}
                    </p>
                  </div>

                  {/* Progress Bar */}
                  <div
                    className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[#F3F4F6]"
                    role="progressbar"
                    aria-valuenow={goal.percentage}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`Progres ${goal.name} ${goal.percentage} persen`}
                  >
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${goal.percentage}%`,
                        backgroundColor: goal.color,
                      }}
                    />
                  </div>

                  <div className="mt-3 space-y-1 text-xs text-[#6B7280]">
                    {isComplete ? (
                      <p className="font-semibold text-[#047857]">
                        Target dana telah tercapai.
                      </p>
                    ) : (
                      <p className="tabular-nums">
                        Kurang{" "}
                        <strong className="text-[#111827]">
                          {formatRupiah(goal.remainingAmount)}
                        </strong>{" "}
                        lagi
                      </p>
                    )}

                    {goal.deadline && (
                      <p className="inline-flex items-center gap-1.5">
                        <CalendarClock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>
                          Tenggat: {formatDisplayDateWIB(goal.deadline)}
                          {!isComplete && goal.estimatedMonthlyDeposit !== null && (
                            <>
                              {" "}
                              | Estimasi setoran:{" "}
                              <strong className="tabular-nums text-[#111827]">
                                {formatRupiah(goal.estimatedMonthlyDeposit)}/bln
                              </strong>
                            </>
                          )}
                        </span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-4 flex flex-wrap gap-2 border-t border-[#F3F4F6] pt-4">
                  <button
                    type="button"
                    onClick={() => openAllocModal(goal)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#5E48E8] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4C37D6]"
                  >
                    <ArrowDownUp className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Alokasi / Tarik</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(goal)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#F8F9FB]"
                  >
                    <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(goal)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#FED7AA] bg-white px-3 py-1.5 text-xs font-semibold text-[#C2410C] hover:bg-[#FFF7ED]"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Hapus</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Tambah / Edit Target */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#111827]/50 sm:items-center sm:p-4"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setFormOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="goal-form-title"
            className="flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-2xl border border-[#EAECF0] bg-white shadow-xl sm:rounded-xl"
          >
            <div className="flex items-center justify-between border-b border-[#F3F4F6] px-5 py-4">
              <h2
                id="goal-form-title"
                className="text-lg font-bold text-[#111827]"
              >
                {editingGoal ? "Edit Target Tabungan" : "Tambah Target Tabungan"}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Tutup dialog"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleSaveGoal}
              className="flex-1 space-y-4 overflow-y-auto p-5"
              noValidate
            >
              <div>
                <label
                  htmlFor="goal-name"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Nama Target
                </label>
                <input
                  id="goal-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Dana Darurat, Laptop Baru"
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm text-[#111827]"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="goal-target"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    Target Dana (Rp)
                  </label>
                  <input
                    id="goal-target"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="any"
                    value={targetAmount}
                    onChange={(e) => setTargetAmount(e.target.value)}
                    placeholder="10000000"
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm font-semibold tabular-nums text-[#111827]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="goal-current"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    Sudah Terkumpul (Rp)
                  </label>
                  <input
                    id="goal-current"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="any"
                    value={currentAmount}
                    onChange={(e) => setCurrentAmount(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm tabular-nums text-[#111827]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="goal-wallet"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Tautkan ke Dompet (Opsional)
                </label>
                <select
                  id="goal-wallet"
                  value={walletId}
                  onChange={(e) => setWalletId(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                >
                  <option value="">Alokasi Umum (Tanpa dompet spesifik)</option>
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({formatRupiah(w.balance)})
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-[#6B7280]">
                  Dana yang dialokasikan akan memisahkan Saldo Dialokasikan dan
                  Saldo Bebas Pakai di Dashboard.
                </p>
              </div>

              <div>
                <label
                  htmlFor="goal-deadline"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Tenggat Waktu (Opsional, WIB)
                </label>
                <input
                  id="goal-deadline"
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827]"
                />
              </div>

              <div>
                <span className="mb-1.5 block text-sm font-medium text-[#111827]">
                  Ikon &amp; Warna
                </span>
                <div className="mb-2.5 grid grid-cols-4 gap-2">
                  {GOAL_ICON_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setIcon(opt.key)}
                      aria-pressed={icon === opt.key}
                      className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-medium ${
                        icon === opt.key
                          ? "border-[#5E48E8] bg-[#F3F1FF] text-[#4C37D6]"
                          : "border-[#EAECF0] bg-white text-[#6B7280]"
                      }`}
                    >
                      <CategoryIcon name={opt.key} className="h-4 w-4" />
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  {CATEGORY_COLOR_SWATCHES.slice(0, 8).map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => setColor(swatch)}
                      aria-label={`Pilih warna ${swatch}`}
                      aria-pressed={color === swatch}
                      className={`h-8 w-8 rounded-lg border-2 ${
                        color === swatch
                          ? "scale-105 border-[#111827]"
                          : "border-transparent"
                      }`}
                      style={{ backgroundColor: swatch }}
                    />
                  ))}
                </div>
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

              <div className="flex justify-end gap-2 border-t border-[#F3F4F6] pt-4">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="min-h-[44px] rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-semibold text-[#111827] hover:bg-[#F3F4F6]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="min-h-[44px] rounded-lg bg-[#5E48E8] px-5 py-2 text-sm font-semibold text-white hover:bg-[#4C37D6] disabled:opacity-60"
                >
                  {savingForm ? "Menyimpan..." : "Simpan Target"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Alokasi / Tarik Dana */}
      {allocGoal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#111827]/50 sm:items-center sm:p-4"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAllocGoal(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="alloc-modal-title"
            className="w-full max-w-md rounded-t-2xl border border-[#EAECF0] bg-white shadow-xl sm:rounded-xl"
          >
            <div className="flex items-center justify-between border-b border-[#F3F4F6] px-5 py-4">
              <div>
                <h2
                  id="alloc-modal-title"
                  className="text-lg font-bold text-[#111827]"
                >
                  Alokasi Dana: {allocGoal.name}
                </h2>
                <p className="text-xs tabular-nums text-[#6B7280]">
                  Terkumpul {formatRupiah(allocGoal.currentAmount)} dari{" "}
                  {formatRupiah(allocGoal.targetAmount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAllocGoal(null)}
                aria-label="Tutup dialog"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleAllocSubmit}
              className="space-y-4 p-5"
              noValidate
            >
              <div
                role="tablist"
                aria-label="Jenis alokasi"
                className="grid grid-cols-2 gap-1 rounded-lg bg-[#F3F4F6] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={allocMode === "add"}
                  onClick={() => setAllocMode("add")}
                  className={`min-h-[42px] rounded-md text-sm font-semibold ${
                    allocMode === "add"
                      ? "bg-white text-[#047857] shadow-xs"
                      : "text-[#6B7280]"
                  }`}
                >
                  Tambah Alokasi
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={allocMode === "withdraw"}
                  onClick={() => setAllocMode("withdraw")}
                  className={`min-h-[42px] rounded-md text-sm font-semibold ${
                    allocMode === "withdraw"
                      ? "bg-white text-[#C2410C] shadow-xs"
                      : "text-[#6B7280]"
                  }`}
                >
                  Tarik ke Bebas Pakai
                </button>
              </div>

              <div>
                <label
                  htmlFor="alloc-amount"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Nominal (Rp)
                </label>
                <input
                  id="alloc-amount"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="any"
                  value={allocAmount}
                  onChange={(e) => setAllocAmount(e.target.value)}
                  placeholder="Contoh: 250000"
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-base font-semibold tabular-nums text-[#111827]"
                />
                {allocMode === "add" && allocGoal.remainingAmount > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[100000, 500000, allocGoal.remainingAmount].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAllocAmount(String(preset))}
                        className="rounded-md border border-[#EAECF0] bg-[#F8F9FB] px-2.5 py-1 text-xs font-medium tabular-nums text-[#111827] hover:bg-[#F3F4F6]"
                      >
                        {preset === allocGoal.remainingAmount
                          ? `Penuhi (${formatRupiah(preset)})`
                          : `+${formatRupiah(preset)}`}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {allocError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-[#FED7AA] bg-[#FFF7ED] px-3 py-2 text-xs text-[#C2410C]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{allocError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-[#F3F4F6] pt-4">
                <button
                  type="button"
                  onClick={() => setAllocGoal(null)}
                  className="min-h-[44px] rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-semibold text-[#111827] hover:bg-[#F3F4F6]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingAlloc}
                  className="min-h-[44px] rounded-lg bg-[#5E48E8] px-5 py-2 text-sm font-semibold text-white hover:bg-[#4C37D6] disabled:opacity-60"
                >
                  {savingAlloc ? "Menyimpan..." : "Terapkan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
