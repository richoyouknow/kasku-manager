"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRightLeft,
  Layers,
  Plus,
  ScanLine,
  Trash2,
  X,
} from "lucide-react";
import {
  formatDateInputWIB,
  formatTimeInputWIB,
} from "@/lib/date";
import { formatRupiah } from "@/lib/format";
import {
  CategoryDTO,
  SplitItemDTO,
  TransactionDTO,
  TransactionType,
  WalletDTO,
} from "@/lib/types";

interface TransactionFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  editTransaction?: TransactionDTO | null;
  defaultType?: TransactionType;
  defaultWalletId?: string;
}

interface SplitItemRow {
  id: string;
  name: string;
  amount: string;
  categoryId: string;
}

function makeRowId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function TransactionFormModal({
  isOpen,
  onClose,
  onSaved,
  editTransaction,
  defaultType = "expense",
  defaultWalletId,
}: TransactionFormModalProps) {
  const router = useRouter();
  const [wallets, setWallets] = useState<WalletDTO[]>([]);
  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(false);

  const [type, setType] = useState<TransactionType>(defaultType);
  const [walletId, setWalletId] = useState("");
  const [targetWalletId, setTargetWalletId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [adminFee, setAdminFee] = useState("0");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [dateStr, setDateStr] = useState("");
  const [timeStr, setTimeStr] = useState("");

  const [useSplit, setUseSplit] = useState(false);
  const [splitRows, setSplitRows] = useState<SplitItemRow[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Escape key handler (R-26, R-32)
  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  // Fetch active wallets & categories each time modal opens
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    async function loadOptions() {
      setLoadingOptions(true);
      try {
        const [wRes, cRes] = await Promise.all([
          fetch("/api/wallets?includeArchived=true"),
          fetch("/api/categories?includeArchived=true"),
        ]);
        const wData = await wRes.json();
        const cData = await cRes.json();

        if (cancelled) return;

        const loadedWallets: WalletDTO[] = wData?.wallets ?? [];
        const loadedCategories: CategoryDTO[] = cData?.categories ?? [];
        setWallets(loadedWallets);
        setCategories(loadedCategories);

        const activeWallets = loadedWallets.filter((w) => !w.isArchived);

        if (editTransaction) {
          setType(editTransaction.type);
          setWalletId(editTransaction.walletId);
          setTargetWalletId(editTransaction.targetWalletId ?? "");
          setCategoryId(editTransaction.categoryId ?? "");
          setAmount(String(editTransaction.amount));
          setAdminFee(String(editTransaction.adminFee || 0));
          setTitle(editTransaction.title);
          setNotes(editTransaction.notes ?? "");
          setDateStr(formatDateInputWIB(editTransaction.transactionDate));
          setTimeStr(formatTimeInputWIB(editTransaction.transactionDate));

          if (editTransaction.items && editTransaction.items.length > 0) {
            setUseSplit(true);
            setSplitRows(
              editTransaction.items.map((item) => ({
                id: makeRowId(),
                name: item.name,
                amount: String(item.amount),
                categoryId: item.categoryId ?? "",
              }))
            );
          } else {
            setUseSplit(false);
            setSplitRows([]);
          }
        } else {
          setType(defaultType);
          const initialSource =
            defaultWalletId &&
            activeWallets.some((w) => w.id === defaultWalletId)
              ? defaultWalletId
              : activeWallets[0]?.id ?? "";
          setWalletId(initialSource);
          const secondWallet = activeWallets.find((w) => w.id !== initialSource);
          setTargetWalletId(secondWallet?.id ?? "");

          const matchingCats = loadedCategories.filter(
            (c) => !c.isArchived && c.type === (defaultType === "income" ? "income" : "expense")
          );
          setCategoryId(matchingCats[0]?.id ?? "");
          setAmount("");
          setAdminFee("0");
          setTitle("");
          setNotes("");
          setDateStr(formatDateInputWIB());
          setTimeStr(formatTimeInputWIB());
          setUseSplit(false);
          setSplitRows([]);
        }
        setError(null);
      } catch {
        if (!cancelled) {
          setError("Gagal memuat daftar dompet dan kategori.");
        }
      } finally {
        if (!cancelled) {
          setLoadingOptions(false);
        }
      }
    }

    loadOptions();
    return () => {
      cancelled = true;
    };
  }, [isOpen, editTransaction, defaultType, defaultWalletId]);

  const selectableWallets = useMemo(() => {
    return wallets.filter(
      (w) =>
        !w.isArchived ||
        w.id === editTransaction?.walletId ||
        w.id === editTransaction?.targetWalletId
    );
  }, [wallets, editTransaction]);

  const selectableCategories = useMemo(() => {
    const targetType = type === "income" ? "income" : "expense";
    return categories.filter(
      (c) =>
        c.type === targetType &&
        (!c.isArchived || c.id === editTransaction?.categoryId)
    );
  }, [categories, type, editTransaction]);

  // Keep categoryId aligned when switching between income/expense
  useEffect(() => {
    if (type === "transfer") return;
    if (
      categoryId &&
      selectableCategories.some((c) => c.id === categoryId)
    ) {
      return;
    }
    if (selectableCategories.length > 0 && !editTransaction) {
      setCategoryId(selectableCategories[0].id);
    } else if (
      categoryId &&
      !selectableCategories.some((c) => c.id === categoryId)
    ) {
      setCategoryId(selectableCategories[0]?.id ?? "");
    }
  }, [type, selectableCategories, categoryId, editTransaction]);

  // Keep targetWalletId distinct from walletId
  useEffect(() => {
    if (type !== "transfer") return;
    if (!targetWalletId || targetWalletId === walletId) {
      const alt = selectableWallets.find((w) => w.id !== walletId);
      setTargetWalletId(alt?.id ?? "");
    }
  }, [type, walletId, targetWalletId, selectableWallets]);

  const splitSum = useMemo(() => {
    return splitRows.reduce((acc, row) => {
      const val = Number(row.amount);
      return acc + (Number.isFinite(val) && val > 0 ? val : 0);
    }, 0);
  }, [splitRows]);

  const effectiveAmount = useSplit && type !== "transfer" ? splitSum : Number(amount || 0);
  const numericAdminFee = type === "transfer" ? Number(adminFee || 0) : 0;

  function handleToggleSplit() {
    if (!useSplit) {
      setUseSplit(true);
      if (splitRows.length === 0) {
        setSplitRows([
          {
            id: makeRowId(),
            name: title.trim() || "",
            amount: amount || "",
            categoryId: categoryId || selectableCategories[0]?.id || "",
          },
          {
            id: makeRowId(),
            name: "",
            amount: "",
            categoryId: selectableCategories[0]?.id || "",
          },
        ]);
      }
    } else {
      if (splitSum > 0) {
        setAmount(String(splitSum));
      }
      setUseSplit(false);
    }
  }

  function addSplitRow() {
    setSplitRows((prev) => [
      ...prev,
      {
        id: makeRowId(),
        name: "",
        amount: "",
        categoryId: selectableCategories[0]?.id || "",
      },
    ]);
  }

  function updateSplitRow(
    id: string,
    field: keyof Omit<SplitItemRow, "id">,
    value: string
  ) {
    setSplitRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  }

  function removeSplitRow(id: string) {
    setSplitRows((prev) => {
      const next = prev.filter((r) => r.id !== id);
      if (next.length === 0) {
        setUseSplit(false);
      }
      return next;
    });
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (!walletId) {
      setError("Pilih dompet terlebih dahulu.");
      return;
    }

    if (type === "transfer") {
      if (!targetWalletId) {
        setError("Pilih dompet tujuan untuk transfer.");
        return;
      }
      if (targetWalletId === walletId) {
        setError("Dompet asal dan dompet tujuan harus berbeda.");
        return;
      }
    }

    if (!title.trim()) {
      setError("Isi judul atau keterangan transaksi.");
      return;
    }

    if (!Number.isFinite(effectiveAmount) || effectiveAmount <= 0) {
      setError("Nominal transaksi harus lebih besar dari 0.");
      return;
    }

    if (type === "transfer" && (!Number.isFinite(numericAdminFee) || numericAdminFee < 0)) {
      setError("Biaya admin tidak boleh bernilai negatif.");
      return;
    }

    let itemsPayload: SplitItemDTO[] = [];
    if (useSplit && type !== "transfer") {
      for (const row of splitRows) {
        const itemAmt = Number(row.amount);
        if (!row.name.trim()) {
          setError("Setiap baris rincian item harus memiliki nama.");
          return;
        }
        if (!Number.isFinite(itemAmt) || itemAmt <= 0) {
          setError(`Nominal item "${row.name}" harus lebih besar dari 0.`);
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
    }

    // Jika split aktif dan semua item memakai 1 kategori yang sama, isi categoryId utama
    let resolvedCategoryId: string | null =
      type === "transfer" ? null : categoryId || null;
    if (useSplit && itemsPayload.length > 0) {
      const distinctCats = new Set(
        itemsPayload.map((i) => i.categoryId).filter(Boolean)
      );
      resolvedCategoryId =
        distinctCats.size === 1 ? Array.from(distinctCats)[0] ?? null : null;
    }

    setSubmitting(true);
    try {
      const endpoint = editTransaction
        ? `/api/transactions/${editTransaction.id}`
        : "/api/transactions";
      const method = editTransaction ? "PUT" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          walletId,
          targetWalletId: type === "transfer" ? targetWalletId : null,
          categoryId: resolvedCategoryId,
          amount: effectiveAmount,
          adminFee: type === "transfer" ? numericAdminFee : 0,
          title: title.trim(),
          notes: notes.trim() || null,
          items: itemsPayload,
          date: dateStr,
          time: timeStr,
          source: editTransaction?.source ?? "manual",
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Gagal menyimpan transaksi.");
        return;
      }

      onSaved();
      onClose();
    } catch {
      setError("Terjadi kesalahan jaringan saat menyimpan transaksi.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#111827]/45 sm:items-center sm:p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tx-modal-title"
        className="flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-2xl border border-[#EAECF0] bg-white shadow-lg sm:rounded-xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#EAECF0] px-5 py-4">
          <div className="min-w-0">
            <h2
              id="tx-modal-title"
              className="text-lg font-bold text-[#111827]"
            >
              {editTransaction ? "Ubah Transaksi" : "Catat Transaksi"}
            </h2>
            <p className="text-xs text-[#6B7280]">
              Saldo dompet diperbarui otomatis dalam satu transaksi atomik.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {!editTransaction && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  router.push("/scan");
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#D9D4FA] bg-[#F3F1FF] px-3 py-1.5 text-xs font-semibold text-[#4C37D6] hover:bg-[#EAE6FF]"
              >
                <ScanLine className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Scan Nota</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup dialog"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
            >
              <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 space-y-4 overflow-y-auto px-5 py-4 pb-6"
          noValidate
        >
          {/* Type segmented control */}
          <div
            role="tablist"
            aria-label="Jenis transaksi"
            className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#F3F4F6] p-1"
          >
            {(
              [
                { value: "expense", label: "Pengeluaran" },
                { value: "income", label: "Pemasukan" },
                { value: "transfer", label: "Transfer" },
              ] as const
            ).map((item) => {
              const active = type === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setType(item.value);
                    if (item.value === "transfer") {
                      setUseSplit(false);
                    }
                  }}
                  className={`min-h-[40px] rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                    active
                      ? item.value === "expense"
                        ? "border border-[#EAECF0] bg-white text-[#C2410C]"
                        : item.value === "income"
                        ? "border border-[#EAECF0] bg-white text-[#047857]"
                        : "border border-[#EAECF0] bg-white text-[#4C37D6]"
                      : "text-[#6B7280] hover:text-[#111827]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {loadingOptions ? (
            <p className="py-6 text-center text-sm text-[#6B7280]">
              Memuat daftar dompet dan kategori...
            </p>
          ) : selectableWallets.length === 0 ? (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm text-[#B91C1C]">
              Belum ada dompet aktif. Tambahkan dompet terlebih dahulu di menu
              Dompet.
            </div>
          ) : (
            <>
              {/* Nominal & Biaya Admin */}
              <div
                className={
                  type === "transfer"
                    ? "grid grid-cols-1 gap-3 sm:grid-cols-2"
                    : ""
                }
              >
                <div>
                  <label
                    htmlFor="tx-amount"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    Nominal (Rp)
                  </label>
                  <input
                    id="tx-amount"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="any"
                    disabled={useSplit && type !== "transfer"}
                    value={
                      useSplit && type !== "transfer"
                        ? String(splitSum)
                        : amount
                    }
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="Contoh: 50000"
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-2 text-base font-semibold tabular-nums text-[#111827] placeholder:font-normal placeholder:text-[#6B7280] disabled:bg-[#F8F9FB] disabled:text-[#6B7280]"
                  />
                  {useSplit && type !== "transfer" && (
                    <p className="mt-1 text-xs text-[#6B7280]">
                      Dihitung otomatis dari jumlah seluruh rincian item:{" "}
                      <strong className="tabular-nums text-[#111827]">
                        {formatRupiah(splitSum)}
                      </strong>
                    </p>
                  )}
                </div>

                {type === "transfer" && (
                  <div>
                    <label
                      htmlFor="tx-admin-fee"
                      className="mb-1.5 block text-sm font-medium text-[#111827]"
                    >
                      Biaya Admin (Rp)
                    </label>
                    <input
                      id="tx-admin-fee"
                      type="number"
                      inputMode="numeric"
                      min="0"
                      step="any"
                      value={adminFee}
                      onChange={(e) => setAdminFee(e.target.value)}
                      placeholder="0"
                      className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-2 text-base tabular-nums text-[#111827]"
                    />
                  </div>
                )}
              </div>

              {type === "transfer" && effectiveAmount > 0 && (
                <div className="flex items-center gap-2 rounded-lg border border-[#D9D4FA] bg-[#F3F1FF] px-3.5 py-2.5 text-xs text-[#4C37D6]">
                  <ArrowRightLeft
                    className="h-4 w-4 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span className="tabular-nums">
                    Dompet asal berkurang{" "}
                    <strong>{formatRupiah(effectiveAmount + numericAdminFee)}</strong>,
                    dompet tujuan bertambah{" "}
                    <strong>{formatRupiah(effectiveAmount)}</strong>.
                  </span>
                </div>
              )}

              {/* Wallets */}
              <div
                className={
                  type === "transfer"
                    ? "grid grid-cols-1 gap-3 sm:grid-cols-2"
                    : "grid grid-cols-1 gap-3 sm:grid-cols-2"
                }
              >
                <div>
                  <label
                    htmlFor="tx-wallet"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    {type === "transfer"
                      ? "Dompet Asal"
                      : type === "income"
                      ? "Masuk ke Dompet"
                      : "Keluar dari Dompet"}
                  </label>
                  <select
                    id="tx-wallet"
                    value={walletId}
                    onChange={(e) => setWalletId(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                  >
                    {selectableWallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({formatRupiah(w.balance)})
                        {w.isArchived ? " [Arsip]" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                {type === "transfer" ? (
                  <div>
                    <label
                      htmlFor="tx-target-wallet"
                      className="mb-1.5 block text-sm font-medium text-[#111827]"
                    >
                      Dompet Tujuan
                    </label>
                    <select
                      id="tx-target-wallet"
                      value={targetWalletId}
                      onChange={(e) => setTargetWalletId(e.target.value)}
                      className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                    >
                      {selectableWallets
                        .filter((w) => w.id !== walletId)
                        .map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} ({formatRupiah(w.balance)})
                            {w.isArchived ? " [Arsip]" : ""}
                          </option>
                        ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="tx-category"
                      className="mb-1.5 block text-sm font-medium text-[#111827]"
                    >
                      Kategori{useSplit ? " (Diatur per item)" : ""}
                    </label>
                    <select
                      id="tx-category"
                      disabled={useSplit}
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827] disabled:bg-[#F8F9FB] disabled:text-[#6B7280]"
                    >
                      <option value="">Tanpa Kategori</option>
                      {selectableCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {c.isArchived ? " [Arsip]" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Title */}
              <div>
                <label
                  htmlFor="tx-title"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Judul / Keterangan
                </label>
                <input
                  id="tx-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    type === "transfer"
                      ? "Contoh: Top up GoPay dari BCA"
                      : type === "income"
                      ? "Contoh: Gaji bulanan"
                      : "Contoh: Makan siang warteg"
                  }
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-2 text-sm text-[#111827] placeholder:text-[#6B7280]"
                />
              </div>

              {/* Date & Time (WIB) */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="tx-date"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    Tanggal (WIB)
                  </label>
                  <input
                    id="tx-date"
                    type="date"
                    value={dateStr}
                    onChange={(e) => setDateStr(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="tx-time"
                    className="mb-1.5 block text-sm font-medium text-[#111827]"
                  >
                    Waktu (WIB)
                  </label>
                  <input
                    id="tx-time"
                    type="time"
                    value={timeStr}
                    onChange={(e) => setTimeStr(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                  />
                </div>
              </div>

              {/* Split Item / Multi-Category Section */}
              {type !== "transfer" && (
                <div className="rounded-xl border border-[#EAECF0] bg-[#F8F9FB] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Layers
                        className="h-4 w-4 text-[#5E48E8]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-semibold text-[#111827]">
                        Rincian / Split Item
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleToggleSplit}
                      className="min-h-[38px] rounded-lg border border-[#D1D5DB] bg-white px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#F3F4F6]"
                    >
                      {useSplit ? "Matikan Split Item" : "Aktifkan Split Item"}
                    </button>
                  </div>

                  {useSplit ? (
                    <div className="mt-3 space-y-2.5">
                      {splitRows.map((row, idx) => (
                        <div
                          key={row.id}
                          className="rounded-lg border border-[#EAECF0] bg-white p-2.5"
                        >
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                            <div className="sm:col-span-5">
                              <label
                                htmlFor={`split-name-${row.id}`}
                                className="mb-1 block text-xs font-medium text-[#6B7280]"
                              >
                                Item {idx + 1}
                              </label>
                              <input
                                id={`split-name-${row.id}`}
                                type="text"
                                value={row.name}
                                onChange={(e) =>
                                  updateSplitRow(row.id, "name", e.target.value)
                                }
                                placeholder="Nama barang / rincian"
                                className="min-h-[40px] w-full rounded-md border border-[#D1D5DB] px-2.5 py-1.5 text-sm text-[#111827]"
                              />
                            </div>
                            <div className="sm:col-span-4">
                              <label
                                htmlFor={`split-cat-${row.id}`}
                                className="mb-1 block text-xs font-medium text-[#6B7280]"
                              >
                                Kategori
                              </label>
                              <select
                                id={`split-cat-${row.id}`}
                                value={row.categoryId}
                                onChange={(e) =>
                                  updateSplitRow(
                                    row.id,
                                    "categoryId",
                                    e.target.value
                                  )
                                }
                                className="min-h-[40px] w-full rounded-md border border-[#D1D5DB] bg-white px-2 py-1.5 text-sm text-[#111827]"
                              >
                                <option value="">Tanpa Kategori</option>
                                {selectableCategories.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="flex items-end gap-1.5 sm:col-span-3">
                              <div className="flex-1">
                                <label
                                  htmlFor={`split-amt-${row.id}`}
                                  className="mb-1 block text-xs font-medium text-[#6B7280]"
                                >
                                  Nominal
                                </label>
                                <input
                                  id={`split-amt-${row.id}`}
                                  type="number"
                                  inputMode="numeric"
                                  min="1"
                                  value={row.amount}
                                  onChange={(e) =>
                                    updateSplitRow(
                                      row.id,
                                      "amount",
                                      e.target.value
                                    )
                                  }
                                  placeholder="0"
                                  className="min-h-[40px] w-full rounded-md border border-[#D1D5DB] px-2.5 py-1.5 text-sm tabular-nums text-[#111827]"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => removeSplitRow(row.id)}
                                aria-label={`Hapus item ${idx + 1}`}
                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]"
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

                      <button
                        type="button"
                        onClick={addSplitRow}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-dashed border-[#5E48E8] bg-white px-3 py-1.5 text-xs font-semibold text-[#4C37D6] hover:bg-[#F3F1FF]"
                      >
                        <Plus
                          className="h-4 w-4"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        Tambah Baris Item
                      </button>
                    </div>
                  ) : (
                    <p className="mt-1.5 text-xs text-[#6B7280]">
                      Gunakan split item untuk memecah satu struk belanja ke
                      beberapa barang atau kategori berbeda.
                    </p>
                  )}
                </div>
              )}

              {/* Notes */}
              <div>
                <label
                  htmlFor="tx-notes"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Catatan (Opsional)
                </label>
                <textarea
                  id="tx-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Tambahkan catatan tambahan jika perlu"
                  className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-2 text-sm text-[#111827] placeholder:text-[#6B7280]"
                />
              </div>
            </>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#B91C1C]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}

          {/* Footer actions */}
          <div className="flex flex-col-reverse gap-2 border-t border-[#EAECF0] pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-semibold text-[#111827] hover:bg-[#F3F4F6]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting || loadingOptions || selectableWallets.length === 0}
              className="min-h-[44px] rounded-lg bg-[#5E48E8] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#4C37D6] active:bg-[#3F2BC2] disabled:opacity-60"
            >
              {submitting
                ? "Menyimpan..."
                : editTransaction
                ? "Simpan Perubahan"
                : "Simpan Transaksi"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
