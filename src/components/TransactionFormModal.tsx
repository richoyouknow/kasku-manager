"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRightLeft,
  Calendar,
  Clock,
  Layers,
  Plus,
  ScanLine,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { CategoryIcon } from "@/lib/category-icons";
import { DatePicker } from "@/components/DatePicker";
import { OptionPicker } from "@/components/OptionPicker";
import { WalletPicker } from "@/components/WalletPicker";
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#111827]/50 backdrop-blur-[1px] sm:items-center sm:p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tx-modal-title"
        className="flex max-h-[94dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl sm:rounded-3xl"
      >
        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
          noValidate
        >
          {/* Modern Gradient Hero Header + Large Amount Input */}
          <div className="shrink-0 bg-gradient-to-br from-[#6D56F5] via-[#5E48E8] to-[#4A36C8] px-5 pb-7 pt-4 text-white">
            {/* Top Bar */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup dialog"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
              >
                <X className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
              </button>

              <h2
                id="tx-modal-title"
                className="text-sm font-bold tracking-tight text-white sm:text-base"
              >
                {editTransaction ? "Ubah Transaksi" : "Catat Transaksi"}
              </h2>

              {!editTransaction ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    router.push("/scan");
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/25"
                >
                  <ScanLine className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                  <span>Scan Nota</span>
                </button>
              ) : (
                <span className="w-10" aria-hidden="true" />
              )}
            </div>

            {/* Translucent 3-Tab Switcher */}
            <div
              role="tablist"
              aria-label="Jenis transaksi"
              className="mt-4 grid grid-cols-3 gap-1 rounded-full bg-white/15 p-1 backdrop-blur-sm"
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
                    className={`min-h-[36px] rounded-full px-3 py-1.5 text-xs font-semibold transition-all sm:text-sm ${
                      active
                        ? "bg-white text-[#111827] shadow-sm"
                        : "text-white/85 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {/* Centered Large Amount Input */}
            <div className="mt-4 text-center">
              <label
                htmlFor="tx-amount"
                className="block text-[11px] font-medium text-white/80"
              >
                {useSplit && type !== "transfer"
                  ? "Total Otomatis dari Split Item"
                  : "Nominal Transaksi"}
              </label>
              <div className="mt-1 flex items-center justify-center gap-1.5">
                <span className="text-2xl font-bold text-white/85 sm:text-3xl">
                  Rp
                </span>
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
                  placeholder="0"
                  className="w-48 bg-transparent text-center text-3xl font-bold tabular-nums text-white placeholder:text-white/45 focus:outline-none disabled:opacity-80 sm:w-56 sm:text-4xl"
                />
              </div>

              {type === "transfer" && (
                <div className="mt-2.5 inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1 text-xs">
                  <label htmlFor="tx-admin-fee" className="text-white/85">
                    Biaya Admin Rp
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
                    className="w-20 bg-transparent text-right font-semibold tabular-nums text-white placeholder:text-white/50 focus:outline-none"
                  />
                </div>
              )}
            </div>
          </div>

          {/* White Rounded Body Sheet */}
          <div
            className="-mt-4 flex-1 space-y-4 overflow-y-auto rounded-t-[24px] bg-white px-5 pb-6 pt-5"
            style={{
              paddingBottom:
                "calc(1.25rem + env(safe-area-inset-bottom, 0px))",
            }}
          >
            {loadingOptions ? (
              <p className="py-8 text-center text-sm text-[#6B7280]">
                Memuat daftar dompet dan kategori...
              </p>
            ) : selectableWallets.length === 0 ? (
              <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm text-[#B91C1C]">
                Belum ada dompet aktif. Tambahkan dompet terlebih dahulu di menu
                Dompet.
              </div>
            ) : (
              <>
                {type === "transfer" && effectiveAmount > 0 && (
                  <div className="flex items-center gap-2 rounded-2xl border border-[#D9D4FA] bg-[#F3F1FF] px-3.5 py-2.5 text-xs text-[#4C37D6]">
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

                {/* Visual Category Grid (when not transfer & not split) */}
                {type !== "transfer" && !useSplit && (
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#6B7280]">
                        Kategori
                      </span>
                      <span className="text-[11px] font-medium text-[#9CA3AF]">
                        {selectableCategories.find((c) => c.id === categoryId)
                          ?.name || "Tanpa Kategori"}
                      </span>
                    </div>
                    <div className="grid max-h-48 grid-cols-3 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-4">
                      {selectableCategories.map((cat) => {
                        const selected = categoryId === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setCategoryId(cat.id)}
                            aria-pressed={selected}
                            className={`flex min-h-[70px] flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-2 text-center transition-all ${
                              selected
                                ? "border-[#5E48E8] bg-[#F3F1FF] text-[#4C37D6] ring-1 ring-[#5E48E8]"
                                : "border-[#EAECF0] bg-[#F8F9FC] text-[#374151] hover:bg-white"
                            }`}
                          >
                            <span
                              className="flex h-8 w-8 items-center justify-center rounded-xl"
                              style={{
                                backgroundColor: selected
                                  ? "#5E48E8"
                                  : `${cat.color || "#6B7280"}1A`,
                                color: selected
                                  ? "#FFFFFF"
                                  : cat.color || "#6B7280",
                              }}
                            >
                              <CategoryIcon name={cat.icon} className="h-4 w-4" />
                            </span>
                            <span className="w-full truncate text-[11px] font-semibold">
                              {cat.name}
                            </span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setCategoryId("")}
                        aria-pressed={categoryId === ""}
                        className={`flex min-h-[70px] flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-2 text-center transition-all ${
                          categoryId === ""
                            ? "border-[#5E48E8] bg-[#F3F1FF] text-[#4C37D6] ring-1 ring-[#5E48E8]"
                            : "border-[#EAECF0] bg-[#F8F9FC] text-[#6B7280] hover:bg-white"
                        }`}
                      >
                        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E5E7EB]/60 text-[#6B7280]">
                          <Layers className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="w-full truncate text-[11px] font-semibold">
                          Tanpa
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Title */}
                <div>
                  <label
                    htmlFor="tx-title"
                    className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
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
                    className="min-h-[44px] w-full rounded-xl border border-[#D1D5DB] bg-white px-3.5 py-2 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#5E48E8] focus:outline-none"
                  />
                </div>

                {/* Wallets */}
                <div
                  className={
                    type === "transfer"
                      ? "grid grid-cols-1 gap-3 sm:grid-cols-2"
                      : ""
                  }
                >
                  <div>
                    <label
                      htmlFor="tx-wallet"
                      className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#6B7280]"
                    >
                      <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {type === "transfer"
                          ? "Dompet Asal"
                          : type === "income"
                          ? "Masuk ke Dompet"
                          : "Bayar Pakai Dompet"}
                      </span>
                    </label>
                    <WalletPicker
                      id="tx-wallet"
                      wallets={selectableWallets}
                      value={walletId}
                      onChange={setWalletId}
                      title={
                        type === "transfer" ? "Pilih Dompet Asal" : "Pilih Dompet"
                      }
                    />
                  </div>

                  {type === "transfer" && (
                    <div>
                      <label
                        htmlFor="tx-target-wallet"
                        className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#6B7280]"
                      >
                        <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Dompet Tujuan</span>
                      </label>
                      <WalletPicker
                        id="tx-target-wallet"
                        wallets={selectableWallets.filter((w) => w.id !== walletId)}
                        value={targetWalletId}
                        onChange={setTargetWalletId}
                        title="Pilih Dompet Tujuan"
                        placeholder="Pilih Dompet Tujuan"
                      />
                    </div>
                  )}
                </div>

                {/* Date & Time (WIB) */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="tx-date"
                      className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#6B7280]"
                    >
                      <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Tanggal (WIB)</span>
                    </label>
                    <DatePicker
                      id="tx-date"
                      value={dateStr}
                      onChange={setDateStr}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tx-time"
                      className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#6B7280]"
                    >
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Waktu (WIB)</span>
                    </label>
                    <input
                      id="tx-time"
                      type="time"
                      value={timeStr}
                      onChange={(e) => setTimeStr(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                    />
                  </div>
                </div>

                {/* Split Item / Multi-Category Section */}
                {type !== "transfer" && (
                  <div className="rounded-2xl border border-[#EAECF0] bg-[#F8F9FC] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Layers
                          className="h-4 w-4 text-[#5E48E8]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span className="text-xs font-semibold text-[#111827] sm:text-sm">
                          Rincian / Split Item
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleToggleSplit}
                        className="min-h-[36px] rounded-xl border border-[#D1D5DB] bg-white px-3 py-1 text-xs font-semibold text-[#111827] hover:bg-[#F3F4F6]"
                      >
                        {useSplit ? "Matikan Split Item" : "Aktifkan Split Item"}
                      </button>
                    </div>

                    {useSplit ? (
                      <div className="mt-3 space-y-2.5">
                        {splitRows.map((row, idx) => (
                          <div
                            key={row.id}
                            className="rounded-xl border border-[#EAECF0] bg-white p-2.5"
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
                                  className="min-h-[40px] w-full rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-sm text-[#111827]"
                                />
                              </div>
                              <div className="sm:col-span-4">
                                <label
                                  htmlFor={`split-cat-${row.id}`}
                                  className="mb-1 block text-xs font-medium text-[#6B7280]"
                                >
                                  Kategori
                                </label>
                                <OptionPicker
                                  id={`split-cat-${row.id}`}
                                  compact
                                  title="Pilih Kategori Item"
                                  placeholder="Tanpa Kategori"
                                  value={row.categoryId}
                                  onChange={(val) =>
                                    updateSplitRow(row.id, "categoryId", val)
                                  }
                                  options={[
                                    { value: "", label: "Tanpa Kategori" },
                                    ...selectableCategories.map((c) => ({
                                      value: c.id,
                                      label: c.name,
                                      dotColor: c.color,
                                      iconName: c.icon,
                                    })),
                                  ]}
                                />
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
                                    className="min-h-[40px] w-full rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-sm tabular-nums text-[#111827]"
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => removeSplitRow(row.id)}
                                  aria-label={`Hapus item ${idx + 1}`}
                                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]"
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
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-dashed border-[#5E48E8] bg-white px-3 py-1.5 text-xs font-semibold text-[#4C37D6] hover:bg-[#F3F1FF]"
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
                        Pecah satu struk belanja ke beberapa item atau kategori berbeda.
                      </p>
                    )}
                  </div>
                )}

                {/* Notes */}
                <div>
                  <label
                    htmlFor="tx-notes"
                    className="mb-1.5 block text-xs font-semibold text-[#6B7280]"
                  >
                    Catatan (Opsional)
                  </label>
                  <textarea
                    id="tx-notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Tambahkan catatan tambahan jika perlu"
                    className="w-full rounded-xl border border-[#D1D5DB] bg-white px-3.5 py-2 text-sm text-[#111827] placeholder:text-[#9CA3AF]"
                  />
                </div>
              </>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#B91C1C]"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{error}</span>
              </div>
            )}

            {/* Full-width Primary CTA + Secondary Cancel */}
            <div className="space-y-2 border-t border-[#EAECF0] pt-4 sm:flex sm:flex-row-reverse sm:gap-2.5 sm:space-y-0">
              <button
                type="submit"
                disabled={submitting || loadingOptions || selectableWallets.length === 0}
                className="min-h-[48px] w-full rounded-2xl bg-gradient-to-r from-[#6D56F5] to-[#5E48E8] px-5 py-2.5 text-sm font-bold text-white shadow-[0_6px_16px_rgba(94,72,232,0.28)] transition-all hover:brightness-105 active:scale-[0.99] disabled:opacity-60 sm:flex-1"
              >
                {submitting
                  ? "Menyimpan..."
                  : `${editTransaction ? "Simpan Perubahan" : "Simpan Transaksi"}${
                      effectiveAmount > 0 ? ` · ${formatRupiah(effectiveAmount)}` : ""
                    }`}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] w-full rounded-2xl border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-semibold text-[#111827] hover:bg-[#F3F4F6] sm:w-auto"
              >
                Batal
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
