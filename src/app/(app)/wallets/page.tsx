"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  CheckCircle2,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  Trash2,
  X,
} from "lucide-react";
import { useAppActions } from "@/components/AppShell";
import { DatePicker } from "@/components/DatePicker";
import { OptionPicker } from "@/components/OptionPicker";
import { WalletTypeIcon } from "@/lib/category-icons";
import { fetchJsonCached, getCachedApi } from "@/lib/client-cache";
import { formatDateInputWIB } from "@/lib/date";
import { formatRupiah, WALLET_TYPE_LABELS } from "@/lib/format";
import { WalletDTO, WalletType } from "@/lib/types";

export default function WalletsPage() {
  const { refreshTick, triggerRefresh } = useAppActions();

  const [wallets, setWallets] = useState<WalletDTO[]>(
    () => getCachedApi<{ wallets?: WalletDTO[] }>("/api/wallets?includeArchived=true")?.wallets ?? []
  );
  const [loading, setLoading] = useState<boolean>(
    () => !getCachedApi("/api/wallets?includeArchived=true")
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  // Add / Edit Wallet Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState<WalletDTO | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<WalletType>("bank");
  const [initialBalance, setInitialBalance] = useState("0");
  const [includeInTotal, setIncludeInTotal] = useState(true);
  const [notifKeywords, setNotifKeywords] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);

  // Reconcile Modal
  const [reconcileWallet, setReconcileWallet] = useState<WalletDTO | null>(null);
  const [actualBalance, setActualBalance] = useState("");
  const [reconcileNotes, setReconcileNotes] = useState("");
  const [reconcileDate, setReconcileDate] = useState(() => formatDateInputWIB());
  const [reconcileError, setReconcileError] = useState<string | null>(null);
  const [savingReconcile, setSavingReconcile] = useState(false);

  const loadWallets = useCallback(async () => {
    const url = "/api/wallets?includeArchived=true";
    const cached = getCachedApi<{ wallets?: WalletDTO[] }>(url);
    if (cached) {
      setWallets(cached.wallets ?? []);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await fetchJsonCached<{ wallets?: WalletDTO[]; error?: string }>(url);
      if (!res.ok) {
        setError(res.data?.error || "Gagal mengambil daftar dompet.");
        return;
      }
      setWallets(res.data?.wallets ?? []);
    } catch {
      if (!cached) {
        setError("Tidak dapat terhubung ke server.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWallets();
  }, [loadWallets, refreshTick]);

  // Escape key closes open dialogs
  useEffect(() => {
    if (!formOpen && !reconcileWallet) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setFormOpen(false);
        setReconcileWallet(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [formOpen, reconcileWallet]);

  const activeWallets = useMemo(
    () => wallets.filter((w) => !w.isArchived),
    [wallets]
  );
  const archivedWallets = useMemo(
    () => wallets.filter((w) => w.isArchived),
    [wallets]
  );

  const totalIncluded = useMemo(
    () =>
      activeWallets
        .filter((w) => w.includeInTotal)
        .reduce((sum, w) => sum + w.balance, 0),
    [activeWallets]
  );

  const totalExcluded = useMemo(
    () =>
      activeWallets
        .filter((w) => !w.includeInTotal)
        .reduce((sum, w) => sum + w.balance, 0),
    [activeWallets]
  );

  function openCreateModal() {
    setEditingWallet(null);
    setName("");
    setType("bank");
    setInitialBalance("0");
    setIncludeInTotal(true);
    setNotifKeywords("");
    setFormError(null);
    setFormOpen(true);
  }

  function openEditModal(wallet: WalletDTO) {
    setEditingWallet(wallet);
    setName(wallet.name);
    setType(wallet.type);
    setInitialBalance(String(wallet.balance));
    setIncludeInTotal(wallet.includeInTotal);
    setNotifKeywords(wallet.notifKeywords.join(", "));
    setFormError(null);
    setFormOpen(true);
  }

  function openReconcileModal(wallet: WalletDTO) {
    setReconcileWallet(wallet);
    setActualBalance(String(wallet.balance));
    setReconcileNotes("");
    setReconcileDate(formatDateInputWIB());
    setReconcileError(null);
  }

  async function handleSaveWallet(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);

    if (!name.trim()) {
      setFormError("Nama dompet wajib diisi.");
      return;
    }

    setSavingForm(true);
    try {
      const url = editingWallet
        ? `/api/wallets/${editingWallet.id}`
        : "/api/wallets";
      const method = editingWallet ? "PATCH" : "POST";

      const payload: Record<string, unknown> = {
        name: name.trim(),
        type,
        includeInTotal,
        notifKeywords,
      };
      if (!editingWallet) {
        payload.balance = Number(initialBalance || 0);
      }

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json?.error || "Gagal menyimpan dompet.");
        return;
      }

      setFormOpen(false);
      setNotice(
        editingWallet
          ? `Dompet "${name.trim()}" berhasil diperbarui.`
          : `Dompet "${name.trim()}" berhasil ditambahkan.`
      );
      triggerRefresh();
    } catch {
      setFormError("Gagal terhubung ke server.");
    } finally {
      setSavingForm(false);
    }
  }

  async function handleToggleIncludeInTotal(wallet: WalletDTO) {
    setNotice(null);
    try {
      const res = await fetch(`/api/wallets/${wallet.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ includeInTotal: !wallet.includeInTotal }),
      });
      if (!res.ok) {
        const json = await res.json();
        setError(json?.error || "Gagal mengubah pengaturan total saldo.");
        return;
      }
      setNotice(
        !wallet.includeInTotal
          ? `Dompet "${wallet.name}" kini masuk perhitungan Total Saldo.`
          : `Dompet "${wallet.name}" dikecualikan dari Total Saldo.`
      );
      triggerRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
    }
  }

  async function handleToggleArchive(wallet: WalletDTO) {
    setNotice(null);
    try {
      const res = await fetch(`/api/wallets/${wallet.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isArchived: !wallet.isArchived }),
      });
      if (!res.ok) {
        const json = await res.json();
        setError(json?.error || "Gagal mengubah status arsip dompet.");
        return;
      }
      setNotice(
        !wallet.isArchived
          ? `Dompet "${wallet.name}" telah diarsipkan. Riwayat transaksi tetap tersimpan.`
          : `Dompet "${wallet.name}" berhasil dipulihkan.`
      );
      triggerRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
    }
  }

  async function handleDeleteWallet(wallet: WalletDTO) {
    setNotice(null);
    const hasTx = (wallet.transactionCount ?? 0) > 0;
    const confirmed = window.confirm(
      hasTx
        ? `Dompet "${wallet.name}" memiliki ${wallet.transactionCount} transaksi sehingga akan diarsipkan (bukan dihapus permanen). Lanjutkan?`
        : `Hapus dompet "${wallet.name}" secara permanen?`
    );
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/wallets/${wallet.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Gagal menghapus dompet.");
        return;
      }
      setNotice(json?.message || "Dompet diperbarui.");
      triggerRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
    }
  }

  async function handleReconcileSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!reconcileWallet) return;
    setReconcileError(null);

    const parsed = Number(actualBalance);
    if (!Number.isFinite(parsed)) {
      setReconcileError("Masukkan nominal saldo sebenarnya yang valid.");
      return;
    }

    setSavingReconcile(true);
    try {
      const res = await fetch(`/api/wallets/${reconcileWallet.id}/reconcile`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actualBalance: parsed,
          notes: reconcileNotes.trim() || undefined,
          date: reconcileDate,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setReconcileError(json?.error || "Gagal melakukan penyesuaian saldo.");
        return;
      }

      setReconcileWallet(null);
      setNotice(json?.message || "Saldo dompet berhasil disesuaikan.");
      triggerRefresh();
    } catch {
      setReconcileError("Gagal terhubung ke server.");
    } finally {
      setSavingReconcile(false);
    }
  }

  const reconcileDiff = useMemo(() => {
    if (!reconcileWallet) return 0;
    const target = Number(actualBalance);
    if (!Number.isFinite(target)) return 0;
    return target - reconcileWallet.balance;
  }, [reconcileWallet, actualBalance]);

  const visibleWallets = showArchived ? wallets : activeWallets;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
            Manajemen Dompet
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Kelola rekening, e-wallet, tunai, opsi hitung ke total saldo, arsip,
            serta penyesuaian saldo.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#5E48E8] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#4C37D6] active:bg-[#3F2BC2]"
        >
          <Plus className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
          <span>Tambah Dompet</span>
        </button>
      </div>

      {/* Summary Bar */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-[#EAECF0] bg-white p-5">
          <p className="text-xs font-semibold text-[#6B7280]">
            Total Saldo Masuk Perhitungan
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-[#047857]">
            {formatRupiah(totalIncluded)}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            {activeWallets.filter((w) => w.includeInTotal).length} dompet aktif
          </p>
        </div>

        <div className="rounded-xl border border-[#EAECF0] bg-white p-5">
          <p className="text-xs font-semibold text-[#6B7280]">
            Saldo Dikecualikan dari Total
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-[#111827]">
            {formatRupiah(totalExcluded)}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            {activeWallets.filter((w) => !w.includeInTotal).length} dompet aktif
            dikecualikan, {archivedWallets.length} dompet diarsipkan
          </p>
        </div>
      </div>

      {/* Filter Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex min-h-[44px] items-center gap-2.5 text-sm font-medium text-[#111827]">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="h-4 w-4 rounded border-[#D1D5DB] accent-[#5E48E8]"
          />
          <span>
            Tampilkan dompet yang diarsipkan ({archivedWallets.length})
          </span>
        </label>
      </div>

      {/* Feedback Banner */}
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
            onClick={loadWallets}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#C2410C] bg-white px-3 py-1.5 text-xs font-semibold text-[#C2410C]"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Muat Ulang</span>
          </button>
        </div>
      )}

      {/* Loading / Empty / List */}
      {loading ? (
        <div
          role="status"
          className="rounded-xl border border-[#EAECF0] bg-white p-8 text-center text-sm text-[#6B7280]"
        >
          Memuat daftar dompet...
        </div>
      ) : visibleWallets.length === 0 ? (
        <div className="rounded-xl border border-[#EAECF0] bg-white p-8 text-center">
          <p className="text-sm font-semibold text-[#111827]">
            Belum ada dompet yang ditampilkan
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            Tambahkan dompet baru seperti Tunai, rekening bank, atau e-wallet.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#5E48E8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4C37D6]"
          >
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span>Tambah Dompet</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {visibleWallets.map((wallet) => (
            <article
              key={wallet.id}
              className={`flex flex-col justify-between rounded-xl border p-5 ${
                wallet.isArchived
                  ? "border-[#EAECF0] bg-[#F8F9FB]"
                  : "border-[#EAECF0] bg-white"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${
                        wallet.isArchived
                          ? "bg-[#F3F4F6] text-[#6B7280]"
                          : "bg-[#F3F1FF] text-[#5E48E8]"
                      }`}
                    >
                      <WalletTypeIcon type={wallet.type} className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-bold text-[#111827]">
                        {wallet.name}
                      </h2>
                      <p className="text-xs text-[#6B7280]">
                        {WALLET_TYPE_LABELS[wallet.type] ?? wallet.type} |{" "}
                        {wallet.transactionCount ?? 0} transaksi
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-end gap-1.5">
                    {wallet.isArchived && (
                      <span className="rounded-md border border-[#D1D5DB] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#6B7280]">
                        Diarsipkan
                      </span>
                    )}
                    {!wallet.includeInTotal && !wallet.isArchived && (
                      <span className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-semibold text-[#B45309]">
                        Di luar total
                      </span>
                    )}
                  </div>
                </div>

                <p className="mt-4 text-2xl font-bold tabular-nums text-[#111827]">
                  {formatRupiah(wallet.balance)}
                </p>

                {wallet.notifKeywords.length > 0 && (
                  <p className="mt-2 text-xs text-[#6B7280]">
                    Kata kunci notifikasi: {wallet.notifKeywords.join(", ")}
                  </p>
                )}

                {!wallet.isArchived && (
                  <div className="mt-4 flex items-center justify-between rounded-lg bg-[#F8F9FB] px-3 py-2">
                    <span className="text-xs font-medium text-[#111827]">
                      Hitung ke Total Saldo Dashboard
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={wallet.includeInTotal}
                      onClick={() => handleToggleIncludeInTotal(wallet)}
                      className={`inline-flex min-h-[34px] items-center rounded-md px-3 text-xs font-semibold transition-colors ${
                        wallet.includeInTotal
                          ? "bg-[#5E48E8] text-white hover:bg-[#4C37D6]"
                          : "border border-[#D1D5DB] bg-white text-[#6B7280] hover:bg-[#F3F4F6]"
                      }`}
                    >
                      {wallet.includeInTotal ? "Aktif" : "Nonaktif"}
                    </button>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="mt-4 flex flex-wrap gap-2 border-t border-[#F3F4F6] pt-4">
                {!wallet.isArchived && (
                  <button
                    type="button"
                    onClick={() => openReconcileModal(wallet)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#D9D4FA] bg-[#F3F1FF] px-3 py-1.5 text-xs font-semibold text-[#4C37D6] hover:bg-[#EAE6FF]"
                  >
                    <Scale className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Sesuaikan Saldo</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => openEditModal(wallet)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#F8F9FB]"
                >
                  <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Edit</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleArchive(wallet)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#6B7280] hover:bg-[#F8F9FB] hover:text-[#111827]"
                >
                  {wallet.isArchived ? (
                    <>
                      <ArchiveRestore className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Pulihkan</span>
                    </>
                  ) : (
                    <>
                      <Archive className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Arsipkan</span>
                    </>
                  )}
                </button>

                {(wallet.transactionCount ?? 0) === 0 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteWallet(wallet)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#FED7AA] bg-white px-3 py-1.5 text-xs font-semibold text-[#C2410C] hover:bg-[#FFF7ED]"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Hapus</span>
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Modal Tambah / Edit Dompet */}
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
            aria-labelledby="wallet-form-title"
            className="w-full max-w-md rounded-t-2xl border border-[#EAECF0] bg-white shadow-xl sm:rounded-xl"
          >
            <div className="flex items-center justify-between border-b border-[#F3F4F6] px-5 py-4">
              <h2
                id="wallet-form-title"
                className="text-lg font-bold text-[#111827]"
              >
                {editingWallet ? "Edit Dompet" : "Tambah Dompet Baru"}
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

            <form onSubmit={handleSaveWallet} className="space-y-4 p-5" noValidate>
              <div>
                <label
                  htmlFor="wallet-name"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Nama Dompet
                </label>
                <input
                  id="wallet-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Mandiri, OVO, Dana Darurat"
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm text-[#111827]"
                />
              </div>

              <div>
                <label
                  htmlFor="wallet-type"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Jenis Dompet
                </label>
                <OptionPicker
                  id="wallet-type"
                  title="Jenis Dompet"
                  value={type}
                  onChange={(val) => setType(val as WalletType)}
                  options={[
                    {
                      value: "cash",
                      label: "Tunai (Cash)",
                      dotColor: "#059669",
                    },
                    {
                      value: "bank",
                      label: "Rekening Bank",
                      dotColor: "#2563EB",
                    },
                    {
                      value: "ewallet",
                      label: "E-Wallet (GoPay, OVO, DANA, dll.)",
                      dotColor: "#5E48E8",
                    },
                    {
                      value: "credit",
                      label: "Kartu Kredit / PayLater",
                      dotColor: "#D97706",
                    },
                  ]}
                />
              </div>

              {!editingWallet && (
                <div>
                  <label
                    htmlFor="wallet-balance"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    Saldo Awal (Rp)
                  </label>
                  <input
                    id="wallet-balance"
                    type="number"
                    inputMode="numeric"
                    step="any"
                    value={initialBalance}
                    onChange={(e) => setInitialBalance(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm tabular-nums text-[#111827]"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="wallet-keywords"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Kata Kunci Notifikasi (Opsional, pisahkan koma)
                </label>
                <input
                  id="wallet-keywords"
                  type="text"
                  value={notifKeywords}
                  onChange={(e) => setNotifKeywords(e.target.value)}
                  placeholder="Contoh: BCA, m-BCA, myBCA"
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm text-[#111827]"
                />
              </div>

              <label className="flex min-h-[44px] items-center gap-2.5 text-sm text-[#111827]">
                <input
                  type="checkbox"
                  checked={includeInTotal}
                  onChange={(e) => setIncludeInTotal(e.target.checked)}
                  className="h-4 w-4 rounded border-[#D1D5DB] accent-[#5E48E8]"
                />
                <span>Masukkan ke perhitungan Total Saldo Dashboard</span>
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

      {/* Modal Penyesuaian Saldo (Reconcile) */}
      {reconcileWallet && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#111827]/50 sm:items-center sm:p-4"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReconcileWallet(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reconcile-title"
            className="w-full max-w-md rounded-t-2xl border border-[#EAECF0] bg-white shadow-xl sm:rounded-xl"
          >
            <div className="flex items-center justify-between border-b border-[#F3F4F6] px-5 py-4">
              <div>
                <h2
                  id="reconcile-title"
                  className="text-lg font-bold text-[#111827]"
                >
                  Sesuaikan Saldo: {reconcileWallet.name}
                </h2>
                <p className="text-xs text-[#6B7280]">
                  Selisih saldo akan dicatat otomatis sebagai transaksi
                  penyesuaian.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReconcileWallet(null)}
                aria-label="Tutup dialog"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleReconcileSubmit}
              className="space-y-4 p-5"
              noValidate
            >
              <div className="rounded-lg bg-[#F8F9FB] p-3.5 text-sm">
                <p className="text-xs text-[#6B7280]">Saldo tercatat saat ini</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-[#111827]">
                  {formatRupiah(reconcileWallet.balance)}
                </p>
              </div>

              <div>
                <label
                  htmlFor="reconcile-actual"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Saldo Sebenarnya (Fisik / Mutasi Bank)
                </label>
                <input
                  id="reconcile-actual"
                  type="number"
                  inputMode="numeric"
                  step="any"
                  value={actualBalance}
                  onChange={(e) => setActualBalance(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-base font-semibold tabular-nums text-[#111827]"
                />
              </div>

              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                  reconcileDiff > 0
                    ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                    : reconcileDiff < 0
                    ? "border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]"
                    : "border-[#EAECF0] bg-[#F8F9FB] text-[#6B7280]"
                }`}
              >
                {reconcileDiff === 0 ? (
                  <span>Tidak ada selisih saldo.</span>
                ) : reconcileDiff > 0 ? (
                  <span className="tabular-nums">
                    Selisih masuk:{" "}
                    <strong>+{formatRupiah(reconcileDiff)}</strong> (dicatat
                    sebagai Pemasukan Penyesuaian Saldo).
                  </span>
                ) : (
                  <span className="tabular-nums">
                    Selisih keluar:{" "}
                    <strong>{formatRupiah(reconcileDiff)}</strong> (dicatat
                    sebagai Pengeluaran Penyesuaian Saldo).
                  </span>
                )}
              </div>

              <div>
                <label
                  htmlFor="reconcile-date"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Tanggal Penyesuaian (WIB)
                </label>
                <DatePicker
                  id="reconcile-date"
                  value={reconcileDate}
                  onChange={setReconcileDate}
                />
              </div>

              <div>
                <label
                  htmlFor="reconcile-notes"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Catatan (Opsional)
                </label>
                <input
                  id="reconcile-notes"
                  type="text"
                  value={reconcileNotes}
                  onChange={(e) => setReconcileNotes(e.target.value)}
                  placeholder="Contoh: Cek mutasi akhir minggu"
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm text-[#111827]"
                />
              </div>

              {reconcileError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-[#FED7AA] bg-[#FFF7ED] px-3 py-2 text-xs text-[#C2410C]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{reconcileError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-[#F3F4F6] pt-4">
                <button
                  type="button"
                  onClick={() => setReconcileWallet(null)}
                  className="min-h-[44px] rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-semibold text-[#111827] hover:bg-[#F3F4F6]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingReconcile || reconcileDiff === 0}
                  className="min-h-[44px] rounded-lg bg-[#5E48E8] px-5 py-2 text-sm font-semibold text-white hover:bg-[#4C37D6] disabled:opacity-60"
                >
                  {savingReconcile ? "Menyimpan..." : "Terapkan Penyesuaian"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
