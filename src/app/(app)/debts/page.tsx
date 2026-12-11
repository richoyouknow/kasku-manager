"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HandCoins,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { useAppActions } from "@/components/AppShell";
import { fetchJsonCached, getCachedApi } from "@/lib/client-cache";
import {
  formatDateInputWIB,
  formatDisplayDateWIB,
} from "@/lib/date";
import { formatRupiah } from "@/lib/format";
import {
  DebtRecordDTO,
  DebtStatus,
  DebtType,
  WalletDTO,
} from "@/lib/types";

interface DebtSummary {
  totalPayableRemaining: number;
  totalReceivableRemaining: number;
  openPayableCount: number;
  openReceivableCount: number;
}

const STATUS_BADGES: Record<
  DebtStatus,
  { label: string; className: string }
> = {
  unpaid: {
    label: "Belum Lunas",
    className: "border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]",
  },
  partial: {
    label: "Cicilan",
    className: "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]",
  },
  paid: {
    label: "Lunas",
    className: "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
  },
};

export default function DebtsPage() {
  const { refreshTick, triggerRefresh } = useAppActions();

  const [activeTab, setActiveTab] = useState<DebtType>("payable");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [debts, setDebts] = useState<DebtRecordDTO[]>([]);
  const [summary, setSummary] = useState<DebtSummary>({
    totalPayableRemaining: 0,
    totalReceivableRemaining: 0,
    openPayableCount: 0,
    openReceivableCount: 0,
  });
  const [wallets, setWallets] = useState<WalletDTO[]>([]);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create / Edit Debt Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<DebtRecordDTO | null>(null);
  const [personName, setPersonName] = useState("");
  const [debtType, setDebtType] = useState<DebtType>("payable");
  const [totalAmount, setTotalAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);

  // Payment Modal
  const [payingDebt, setPayingDebt] = useState<DebtRecordDTO | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payWalletId, setPayWalletId] = useState("");
  const [payDate, setPayDate] = useState(() => formatDateInputWIB());
  const [payNotes, setPayNotes] = useState("");
  const [payError, setPayError] = useState<string | null>(null);
  const [savingPay, setSavingPay] = useState(false);

  const loadData = useCallback(async () => {
    const params = new URLSearchParams({ type: activeTab });
    if (statusFilter !== "all") params.set("status", statusFilter);
    const dUrl = `/api/debts?${params.toString()}`;
    const wUrl = "/api/wallets?includeArchived=false";

    const cachedD = getCachedApi<{ debts?: DebtRecordDTO[]; summary?: DebtSummary }>(dUrl);
    const cachedW = getCachedApi<{ wallets?: WalletDTO[] }>(wUrl);
    if (cachedD) {
      setDebts(cachedD.debts ?? []);
      if (cachedD.summary) setSummary(cachedD.summary);
      if (cachedW?.wallets) setWallets(cachedW.wallets);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [dRes, wRes] = await Promise.all([
        fetchJsonCached<{ debts?: DebtRecordDTO[]; summary?: DebtSummary; error?: string }>(dUrl),
        fetchJsonCached<{ wallets?: WalletDTO[] }>(wUrl),
      ]);

      if (!dRes.ok) {
        setError(dRes.data?.error || "Gagal memuat catatan hutang dan piutang.");
        return;
      }

      setDebts(dRes.data?.debts ?? []);
      setSummary(
        dRes.data?.summary ?? {
          totalPayableRemaining: 0,
          totalReceivableRemaining: 0,
          openPayableCount: 0,
          openReceivableCount: 0,
        }
      );
      setWallets(wRes.data?.wallets ?? []);
    } catch {
      if (!cachedD) {
        setError("Tidak dapat terhubung ke server.");
      }
    } finally {
      setLoading(false);
    }
  }, [activeTab, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTick]);

  useEffect(() => {
    if (!formOpen && !payingDebt) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setFormOpen(false);
        setPayingDebt(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [formOpen, payingDebt]);

  function openCreateModal() {
    setEditingDebt(null);
    setPersonName("");
    setDebtType(activeTab);
    setTotalAmount("");
    setDueDate("");
    setNotes("");
    setFormError(null);
    setFormOpen(true);
  }

  function openEditModal(debt: DebtRecordDTO) {
    setEditingDebt(debt);
    setPersonName(debt.personName);
    setDebtType(debt.type);
    setTotalAmount(String(debt.totalAmount));
    setDueDate(debt.dueDate ? formatDateInputWIB(debt.dueDate) : "");
    setNotes(debt.notes ?? "");
    setFormError(null);
    setFormOpen(true);
  }

  function openPayModal(debt: DebtRecordDTO) {
    setPayingDebt(debt);
    setPayAmount(String(debt.remainingAmount));
    setPayWalletId(wallets[0]?.id ?? "");
    setPayDate(formatDateInputWIB());
    setPayNotes("");
    setPayError(null);
  }

  async function handleSaveDebt(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);

    if (!personName.trim()) {
      setFormError("Nama pihak/orang wajib diisi.");
      return;
    }

    const amt = Number(totalAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError("Total nominal harus lebih besar dari 0.");
      return;
    }

    setSavingForm(true);
    try {
      const url = editingDebt ? `/api/debts/${editingDebt.id}` : "/api/debts";
      const method = editingDebt ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personName: personName.trim(),
          type: debtType,
          totalAmount: amt,
          dueDate: dueDate || null,
          notes: notes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json?.error || "Gagal menyimpan catatan.");
        return;
      }

      setFormOpen(false);
      setActiveTab(debtType);
      setNotice(
        editingDebt
          ? `Catatan "${personName.trim()}" berhasil diperbarui.`
          : `Catatan "${personName.trim()}" berhasil ditambahkan.`
      );
      triggerRefresh();
    } catch {
      setFormError("Gagal terhubung ke server.");
    } finally {
      setSavingForm(false);
    }
  }

  async function handleSavePayment(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!payingDebt) return;
    setPayError(null);

    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setPayError("Nominal pembayaran harus lebih besar dari 0.");
      return;
    }

    setSavingPay(true);
    try {
      const res = await fetch(`/api/debts/${payingDebt.id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: amt,
          walletId: payWalletId || null,
          date: payDate,
          notes: payNotes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setPayError(json?.error || "Gagal mencatat pembayaran.");
        return;
      }

      setPayingDebt(null);
      setNotice(json?.message || "Pembayaran cicilan berhasil dicatat.");
      setExpandedIds((prev) => ({ ...prev, [payingDebt.id]: true }));
      triggerRefresh();
    } catch {
      setPayError("Gagal terhubung ke server.");
    } finally {
      setSavingPay(false);
    }
  }

  async function handleDeleteDebt(debt: DebtRecordDTO) {
    const confirmed = window.confirm(
      `Hapus catatan ${debt.type === "payable" ? "hutang" : "piutang"} atas nama "${debt.personName}"?`
    );
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/debts/${debt.id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Gagal menghapus catatan.");
        return;
      }
      setNotice(json?.message || "Catatan berhasil dihapus.");
      triggerRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
    }
  }

  async function handleDeletePayment(debt: DebtRecordDTO, paymentId: string) {
    const confirmed = window.confirm(
      "Hapus riwayat pembayaran ini? Jika terhubung ke dompet, transaksi dan saldo dompet akan dikembalikan otomatis."
    );
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/debts/${debt.id}/payments/${paymentId}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Gagal menghapus riwayat pembayaran.");
        return;
      }
      setNotice(json?.message || "Riwayat pembayaran dihapus.");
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
            Hutang &amp; Piutang
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Catat kewajiban hutang, piutang orang lain, serta riwayat cicilan
            yang tersinkron otomatis ke saldo dompet.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#5E48E8] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#4C37D6] active:bg-[#3F2BC2]"
        >
          <Plus className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
          <span>Tambah Catatan</span>
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-[#EAECF0] bg-white p-5">
          <p className="text-xs font-semibold text-[#6B7280]">
            Total Sisa Hutang Saya
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-[#C2410C]">
            {formatRupiah(summary.totalPayableRemaining)}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            {summary.openPayableCount} catatan belum lunas
          </p>
        </div>

        <div className="rounded-xl border border-[#EAECF0] bg-white p-5">
          <p className="text-xs font-semibold text-[#6B7280]">
            Total Sisa Piutang (Akan Diterima)
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-[#047857]">
            {formatRupiah(summary.totalReceivableRemaining)}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            {summary.openReceivableCount} catatan belum lunas
          </p>
        </div>
      </div>

      {/* Tabs + Status Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Tab hutang dan piutang"
          className="inline-grid grid-cols-2 gap-1 rounded-lg bg-[#F3F4F6] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "payable"}
            onClick={() => setActiveTab("payable")}
            className={`min-h-[44px] rounded-md px-5 py-2 text-sm font-semibold transition-colors ${
              activeTab === "payable"
                ? "bg-white text-[#C2410C] shadow-xs"
                : "text-[#6B7280] hover:text-[#111827]"
            }`}
          >
            Hutang Saya
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "receivable"}
            onClick={() => setActiveTab("receivable")}
            className={`min-h-[44px] rounded-md px-5 py-2 text-sm font-semibold transition-colors ${
              activeTab === "receivable"
                ? "bg-white text-[#047857] shadow-xs"
                : "text-[#6B7280] hover:text-[#111827]"
            }`}
          >
            Piutang
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="debt-status-filter"
            className="text-xs font-semibold text-[#6B7280]"
          >
            Status
          </label>
          <select
            id="debt-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[44px] rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
          >
            <option value="all">Semua Status</option>
            <option value="unpaid">Belum Lunas</option>
            <option value="partial">Cicilan</option>
            <option value="paid">Lunas</option>
          </select>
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
          Memuat catatan {activeTab === "payable" ? "hutang" : "piutang"}...
        </div>
      ) : debts.length === 0 ? (
        <div className="rounded-xl border border-[#EAECF0] bg-white p-8 text-center">
          <p className="text-sm font-semibold text-[#111827]">
            Belum ada catatan {activeTab === "payable" ? "hutang" : "piutang"}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            Tambahkan catatan baru agar jadwal pelunasan dan riwayat cicilan
            terpantau rapi.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#5E48E8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4C37D6]"
          >
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span>
              Tambah {activeTab === "payable" ? "Hutang" : "Piutang"}
            </span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {debts.map((debt) => {
            const pct =
              debt.totalAmount > 0
                ? Math.min(100, Math.round((debt.paidAmount / debt.totalAmount) * 100))
                : 0;
            const badge = STATUS_BADGES[debt.status];
            const isExpanded = Boolean(expandedIds[debt.id]);

            return (
              <article
                key={debt.id}
                className="rounded-xl border border-[#EAECF0] bg-white p-5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-[#111827]">
                        {debt.personName}
                      </h2>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    {debt.dueDate && (
                      <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-[#6B7280]">
                        <CalendarClock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>
                          Jatuh tempo: {formatDisplayDateWIB(debt.dueDate)}
                        </span>
                      </p>
                    )}

                    {debt.notes && (
                      <p className="mt-1 text-xs text-[#6B7280]">{debt.notes}</p>
                    )}
                  </div>

                  <div className="sm:text-right">
                    <p className="text-xs text-[#6B7280]">
                      {debt.status === "paid" ? "Total Lunas" : "Sisa Tagihan"}
                    </p>
                    <p
                      className={`text-xl font-bold tabular-nums ${
                        debt.status === "paid"
                          ? "text-[#047857]"
                          : debt.type === "payable"
                          ? "text-[#C2410C]"
                          : "text-[#047857]"
                      }`}
                    >
                      {debt.status === "paid"
                        ? formatRupiah(debt.totalAmount)
                        : formatRupiah(debt.remainingAmount)}
                    </p>
                    <p className="text-xs tabular-nums text-[#6B7280]">
                      Terbayar {formatRupiah(debt.paidAmount)} /{" "}
                      {formatRupiah(debt.totalAmount)} ({pct}%)
                    </p>
                  </div>
                </div>

                {/* Progress Bar */}
                <div
                  className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-[#F3F4F6]"
                  role="progressbar"
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`Progres pelunasan ${debt.personName} ${pct} persen`}
                >
                  <div
                    className={`h-full rounded-full ${
                      debt.status === "paid" ? "bg-[#10B981]" : "bg-[#F97316]"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {/* Actions */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#F3F4F6] pt-4">
                  <div className="flex flex-wrap gap-2">
                    {debt.status !== "paid" && (
                      <button
                        type="button"
                        onClick={() => openPayModal(debt)}
                        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#5E48E8] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4C37D6]"
                      >
                        <HandCoins className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>
                          {debt.type === "payable"
                            ? "Bayar Cicilan / Lunasi"
                            : "Terima Cicilan / Pelunasan"}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openEditModal(debt)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#F8F9FB]"
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteDebt(debt)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#FED7AA] bg-white px-3 py-1.5 text-xs font-semibold text-[#C2410C] hover:bg-[#FFF7ED]"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Hapus</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedIds((prev) => ({
                        ...prev,
                        [debt.id]: !prev[debt.id],
                      }))
                    }
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#6B7280] hover:bg-[#F8F9FB] hover:text-[#111827]"
                  >
                    <span>Riwayat Cicilan ({debt.payments.length})</span>
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    )}
                  </button>
                </div>

                {/* Payment History */}
                {isExpanded && (
                  <div className="mt-3 rounded-lg border border-[#F3F4F6] bg-[#F8F9FB] p-3.5">
                    {debt.payments.length === 0 ? (
                      <p className="text-xs text-[#6B7280]">
                        Belum ada pembayaran cicilan tercatat.
                      </p>
                    ) : (
                      <ul className="divide-y divide-[#EAECF0]">
                        {debt.payments.map((p) => (
                          <li
                            key={p.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                          >
                            <div>
                              <p className="text-xs font-bold tabular-nums text-[#111827]">
                                {formatRupiah(p.amount)}
                                {p.walletName && (
                                  <span className="ml-1.5 font-medium text-[#047857]">
                                    (Dompet: {p.walletName})
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-[#6B7280]">
                                {formatDisplayDateWIB(p.paymentDate)}
                                {p.notes ? ` | ${p.notes}` : ""}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeletePayment(debt, p.id)}
                              aria-label="Hapus riwayat pembayaran ini"
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-[#FED7AA] bg-white px-2.5 text-[11px] font-semibold text-[#C2410C] hover:bg-[#FFF7ED]"
                            >
                              <Trash2 className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                              <span>Batalkan</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Tambah / Edit Hutang-Piutang */}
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
            aria-labelledby="debt-form-title"
            className="w-full max-w-md rounded-t-2xl border border-[#EAECF0] bg-white shadow-xl sm:rounded-xl"
          >
            <div className="flex items-center justify-between border-b border-[#F3F4F6] px-5 py-4">
              <h2
                id="debt-form-title"
                className="text-lg font-bold text-[#111827]"
              >
                {editingDebt ? "Edit Catatan" : "Tambah Catatan Hutang/Piutang"}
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

            <form onSubmit={handleSaveDebt} className="space-y-4 p-5" noValidate>
              {!editingDebt && (
                <div>
                  <label
                    htmlFor="debt-type"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    Jenis Catatan
                  </label>
                  <select
                    id="debt-type"
                    value={debtType}
                    onChange={(e) => setDebtType(e.target.value as DebtType)}
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                  >
                    <option value="payable">Hutang Saya (Saya berhutang)</option>
                    <option value="receivable">Piutang (Orang lain berhutang ke saya)</option>
                  </select>
                </div>
              )}

              <div>
                <label
                  htmlFor="debt-person"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Nama Orang / Pihak
                </label>
                <input
                  id="debt-person"
                  type="text"
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  placeholder="Contoh: Budi, Ibu, Kantor"
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm text-[#111827]"
                />
              </div>

              <div>
                <label
                  htmlFor="debt-amount"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Total Nominal (Rp)
                </label>
                <input
                  id="debt-amount"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="any"
                  value={totalAmount}
                  onChange={(e) => setTotalAmount(e.target.value)}
                  placeholder="Contoh: 500000"
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-base font-semibold tabular-nums text-[#111827]"
                />
              </div>

              <div>
                <label
                  htmlFor="debt-due"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Tanggal Jatuh Tempo (Opsional, WIB)
                </label>
                <input
                  id="debt-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827]"
                />
              </div>

              <div>
                <label
                  htmlFor="debt-notes"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Catatan (Opsional)
                </label>
                <textarea
                  id="debt-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Keterangan pinjaman atau kesepakatan cicilan"
                  className="w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm text-[#111827]"
                />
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
                  {savingForm ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Cicilan / Pelunasan */}
      {payingDebt && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#111827]/50 sm:items-center sm:p-4"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPayingDebt(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pay-modal-title"
            className="w-full max-w-md rounded-t-2xl border border-[#EAECF0] bg-white shadow-xl sm:rounded-xl"
          >
            <div className="flex items-center justify-between border-b border-[#F3F4F6] px-5 py-4">
              <div>
                <h2
                  id="pay-modal-title"
                  className="text-lg font-bold text-[#111827]"
                >
                  {payingDebt.type === "payable"
                    ? `Bayar Hutang: ${payingDebt.personName}`
                    : `Terima Piutang: ${payingDebt.personName}`}
                </h2>
                <p className="text-xs tabular-nums text-[#6B7280]">
                  Sisa belum lunas: {formatRupiah(payingDebt.remainingAmount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayingDebt(null)}
                aria-label="Tutup dialog"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSavePayment} className="space-y-4 p-5" noValidate>
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="pay-amount"
                    className="text-sm font-medium text-[#111827]"
                  >
                    Nominal Pembayaran (Rp)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setPayAmount(String(payingDebt.remainingAmount))
                    }
                    className="text-xs font-semibold text-[#047857] hover:underline"
                  >
                    Lunasi Semua ({formatRupiah(payingDebt.remainingAmount)})
                  </button>
                </div>
                <input
                  id="pay-amount"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="any"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-base font-semibold tabular-nums text-[#111827]"
                />
              </div>

              <div>
                <label
                  htmlFor="pay-wallet"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Sinkronkan ke Dompet (Otomatis Catat Transaksi)
                </label>
                <select
                  id="pay-wallet"
                  value={payWalletId}
                  onChange={(e) => setPayWalletId(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                >
                  <option value="">Jangan ubah saldo dompet</option>
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({formatRupiah(w.balance)})
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-[#6B7280]">
                  {payWalletId
                    ? payingDebt.type === "payable"
                      ? "Saldo dompet terpilih akan berkurang otomatis dan tercatat di Riwayat Transaksi."
                      : "Saldo dompet terpilih akan bertambah otomatis dan tercatat di Riwayat Transaksi."
                    : "Pembayaran hanya dicatat di riwayat hutang/piutang tanpa mutasi dompet."}
                </p>
              </div>

              <div>
                <label
                  htmlFor="pay-date"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Tanggal Pembayaran (WIB)
                </label>
                <input
                  id="pay-date"
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827]"
                />
              </div>

              <div>
                <label
                  htmlFor="pay-notes"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Catatan (Opsional)
                </label>
                <input
                  id="pay-notes"
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Contoh: Cicilan ke-1 via transfer"
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm text-[#111827]"
                />
              </div>

              {payError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-[#FED7AA] bg-[#FFF7ED] px-3 py-2 text-xs text-[#C2410C]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{payError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-[#F3F4F6] pt-4">
                <button
                  type="button"
                  onClick={() => setPayingDebt(null)}
                  className="min-h-[44px] rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-semibold text-[#111827] hover:bg-[#F3F4F6]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingPay}
                  className="min-h-[44px] rounded-lg bg-[#5E48E8] px-5 py-2 text-sm font-semibold text-white hover:bg-[#4C37D6] disabled:opacity-60"
                >
                  {savingPay ? "Memproses..." : "Simpan Pembayaran"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
