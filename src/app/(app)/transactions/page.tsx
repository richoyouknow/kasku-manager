"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRightLeft,
  Calendar,
  CheckCircle2,
  Download,
  Filter,
  Layers,
  MoreVertical,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Search,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { useAppActions } from "@/components/AppShell";
import { DatePicker } from "@/components/DatePicker";
import { MonthPicker } from "@/components/MonthPicker";
import { OptionPicker } from "@/components/OptionPicker";
import { WalletPicker } from "@/components/WalletPicker";
import { CategoryIcon } from "@/lib/category-icons";
import { fetchJsonCached, getCachedApi } from "@/lib/client-cache";
import {
  formatDisplayDateTimeWIB,
  formatMonthInputWIB,
} from "@/lib/date";
import {
  formatRupiah,
  formatSignedRupiah,
  TRANSACTION_SOURCE_LABELS,
} from "@/lib/format";
import { CategoryDTO, TransactionDTO, WalletDTO } from "@/lib/types";

interface TransactionsSummary {
  totalIncome: number;
  totalExpense: number;
  totalTransfer: number;
  totalAdminFee: number;
}

function TransactionsContent() {
  const { openTransactionModal, refreshTick, triggerRefresh } = useAppActions();
  const searchParams = useSearchParams();
  const initialQ = searchParams.get("q") ?? "";
  const initialStartDate = searchParams.get("startDate") ?? "";
  const initialEndDate = searchParams.get("endDate") ?? "";
  const initialTypeParam = searchParams.get("type");
  const initialType =
    initialTypeParam === "income" ||
    initialTypeParam === "expense" ||
    initialTypeParam === "transfer"
      ? initialTypeParam
      : "all";

  const [transactions, setTransactions] = useState<TransactionDTO[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [summary, setSummary] = useState<TransactionsSummary>({
    totalIncome: 0,
    totalExpense: 0,
    totalTransfer: 0,
    totalAdminFee: 0,
  });

  const [wallets, setWallets] = useState<WalletDTO[]>(
    () => getCachedApi<{ wallets?: WalletDTO[] }>("/api/wallets?includeArchived=true")?.wallets ?? []
  );
  const [categories, setCategories] = useState<CategoryDTO[]>(
    () => getCachedApi<{ categories?: CategoryDTO[] }>("/api/categories?includeArchived=true")?.categories ?? []
  );

  // Filters
  const [q, setQ] = useState(initialQ);
  const [month, setMonth] = useState<string>(() => formatMonthInputWIB());
  const [startDate, setStartDate] = useState(initialStartDate);
  const [endDate, setEndDate] = useState(initialEndDate);
  const [walletId, setWalletId] = useState("all");
  const [categoryId, setCategoryId] = useState("all");
  const [type, setType] = useState(initialType);
  const [source, setSource] = useState("all");
  const [filtersExpanded, setFiltersExpanded] = useState(false);

  // Sync URL query params when navigating from top header search or dashboard shortcuts
  useEffect(() => {
    const paramQ = searchParams.get("q");
    if (paramQ !== null) {
      setQ(paramQ);
    }
    const paramType = searchParams.get("type");
    if (
      paramType === "income" ||
      paramType === "expense" ||
      paramType === "transfer"
    ) {
      setType(paramType);
    }
    const paramStart = searchParams.get("startDate");
    const paramEnd = searchParams.get("endDate");
    if (paramStart !== null) {
      setStartDate(paramStart);
    }
    if (paramEnd !== null) {
      setEndDate(paramEnd);
    }
  }, [searchParams]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selectedTx, setSelectedTx] = useState<TransactionDTO | null>(null);

  useEffect(() => {
    if (!selectedTx) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSelectedTx(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedTx]);

  // Load filter options
  useEffect(() => {
    let cancelled = false;
    async function loadOptions() {
      try {
        const [wRes, cRes] = await Promise.all([
          fetchJsonCached<{ wallets?: WalletDTO[] }>("/api/wallets?includeArchived=true"),
          fetchJsonCached<{ categories?: CategoryDTO[] }>("/api/categories?includeArchived=true"),
        ]);
        if (!cancelled) {
          setWallets(wRes.data?.wallets ?? []);
          setCategories(cRes.data?.categories ?? []);
        }
      } catch {
        // Non-blocking
      }
    }
    loadOptions();
    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (startDate || endDate) {
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
    } else if (month && month !== "all") {
      params.set("month", month);
    }
    if (walletId !== "all") params.set("walletId", walletId);
    if (categoryId !== "all") params.set("categoryId", categoryId);
    if (type !== "all") params.set("type", type);
    if (source !== "all") params.set("source", source);
    return params.toString();
  }, [q, month, startDate, endDate, walletId, categoryId, type, source]);

  const hasCustomFilter = Boolean(
    q.trim() ||
      startDate ||
      endDate ||
      walletId !== "all" ||
      categoryId !== "all" ||
      type !== "all" ||
      source !== "all" ||
      month !== formatMonthInputWIB()
  );

  const loadTransactions = useCallback(async () => {
    const url = `/api/transactions${queryString ? `?${queryString}` : ""}`;
    const cached = getCachedApi<{
      transactions?: TransactionDTO[];
      totalCount?: number;
      summary?: TransactionsSummary;
    }>(url);

    if (cached) {
      setTransactions(cached.transactions ?? []);
      setTotalCount(cached.totalCount ?? 0);
      if (cached.summary) setSummary(cached.summary);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await fetchJsonCached<{
        transactions?: TransactionDTO[];
        totalCount?: number;
        summary?: TransactionsSummary;
        error?: string;
      }>(url);
      if (!res.ok) {
        setError(res.data?.error || "Gagal memuat daftar transaksi.");
        return;
      }
      setTransactions(res.data?.transactions ?? []);
      setTotalCount(res.data?.totalCount ?? 0);
      setSummary(
        res.data?.summary ?? {
          totalIncome: 0,
          totalExpense: 0,
          totalTransfer: 0,
          totalAdminFee: 0,
        }
      );
    } catch {
      if (!cached) {
        setError("Tidak dapat terhubung ke server.");
      }
    } finally {
      setLoading(false);
    }
  }, [queryString]);

  const initialTxLoadRef = useRef(true);
  useEffect(() => {
    if (initialTxLoadRef.current) {
      initialTxLoadRef.current = false;
      loadTransactions();
      return;
    }
    const timer = setTimeout(() => {
      loadTransactions();
    }, q.trim() ? 150 : 0);
    return () => clearTimeout(timer);
  }, [loadTransactions, refreshTick, q]);

  function handleResetFilters() {
    setQ("");
    setMonth(formatMonthInputWIB());
    setStartDate("");
    setEndDate("");
    setWalletId("all");
    setCategoryId("all");
    setType("all");
    setSource("all");
  }

  async function handleDelete(tx: TransactionDTO) {
    const confirmed = window.confirm(
      `Hapus transaksi "${tx.title}" sebesar ${formatRupiah(tx.amount)}? Saldo dompet terkait akan dikembalikan secara otomatis.`
    );
    if (!confirmed) return;

    setDeletingId(tx.id);
    setNotice(null);
    setError(null);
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
        json?.message ||
          "Transaksi dihapus dan saldo dompet telah dikembalikan."
      );
      triggerRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setDeletingId(null);
    }
  }

  const exportCsvUrl = `/api/transactions/export${
    queryString ? `?${queryString}` : ""
  }`;

  return (
    <div className="space-y-4 md:space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center justify-between gap-2 sm:block">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
              Riwayat Transaksi
            </h1>
            <p className="mt-1 hidden text-sm text-[#6B7280] sm:block">
              Cari, saring berdasarkan rentang WIB, ubah, hapus, atau ekspor
              transaksi ke CSV.
            </p>
          </div>
          <div className="flex items-center gap-1.5 sm:hidden">
            <Link
              href="/scan"
              className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-[#D9D4FA] bg-[#F3F1FF] px-3 py-1.5 text-xs font-semibold text-[#4C37D6]"
            >
              <ScanLine className="h-3.5 w-3.5" strokeWidth={1.85} aria-hidden="true" />
              <span>Scan</span>
            </Link>
            <a
              href={exportCsvUrl}
              download
              aria-label="Export CSV"
              className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#111827]"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.85} aria-hidden="true" />
              <span>CSV</span>
            </a>
          </div>
        </div>

        <div className="hidden flex-wrap items-center gap-2 sm:flex">
          <a
            href={exportCsvUrl}
            download
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F3F4F6]"
          >
            <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Export CSV</span>
          </a>
          <button
            type="button"
            onClick={() => openTransactionModal()}
            className="hidden min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#5E48E8] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#4C37D6] active:bg-[#3F2BC2] md:inline-flex"
          >
            <Plus className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
            <span>Catat Transaksi</span>
          </button>
        </div>
      </div>

      {/* Search & Filter Panel */}
      <section
        aria-label="Pencarian dan filter transaksi"
        className="rounded-2xl border border-[#EAECF0] bg-white p-3 sm:p-4 md:rounded-xl"
      >
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <label htmlFor="tx-search" className="sr-only">
              Cari transaksi
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              id="tx-search"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari transaksi, dompet, kategori..."
              className="min-h-[42px] w-full rounded-xl border border-[#EAECF0] bg-[#F8F9FC] py-2 pl-9 pr-3 text-sm text-[#111827] placeholder:text-[#6B7280] focus:border-[#5E48E8] focus:bg-white sm:rounded-lg sm:border-[#D1D5DB] sm:bg-white"
            />
          </div>

          <button
            type="button"
            onClick={() => setFiltersExpanded((prev) => !prev)}
            aria-expanded={filtersExpanded}
            className={`relative inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold sm:rounded-lg sm:px-3.5 sm:text-sm lg:hidden ${
              filtersExpanded
                ? "border-[#5E48E8] bg-[#F3F1FF] text-[#4C37D6]"
                : "border-[#D1D5DB] bg-white text-[#111827] hover:bg-[#F8F9FB]"
            }`}
          >
            <Filter className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Filter</span>
            {hasCustomFilter && (
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-[#5E48E8]"
              />
            )}
          </button>

          {hasCustomFilter && (
            <button
              type="button"
              onClick={handleResetFilters}
              aria-label="Reset filter"
              className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#EAECF0] bg-[#F8F9FB] px-3 py-2 text-xs font-semibold text-[#111827] hover:bg-[#F3F4F6] sm:rounded-lg"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}
        </div>

        {/* Filter Controls Grid (always visible on lg+, toggleable on mobile/tablet) */}
        <div
          className={`mt-4 grid grid-cols-1 gap-3 border-t border-[#F3F4F6] pt-4 sm:grid-cols-2 lg:grid lg:grid-cols-6 ${
            filtersExpanded ? "grid" : "hidden lg:grid"
          }`}
        >
          <div>
            <label
              htmlFor="filter-month"
              className="mb-1 block text-xs font-semibold text-[#6B7280]"
            >
              Bulan (WIB)
            </label>
            <MonthPicker
              id="filter-month"
              allowAll
              disabled={Boolean(startDate || endDate)}
              value={month}
              onChange={setMonth}
              variant="light"
              ariaLabel="Filter bulan"
              className="min-h-[42px] w-full"
            />
          </div>

          <div>
            <label
              htmlFor="filter-start"
              className="mb-1 block text-xs font-semibold text-[#6B7280]"
            >
              Dari Tanggal (WIB)
            </label>
            <DatePicker
              id="filter-start"
              allowClear
              compact
              placeholder="Pilih tanggal"
              value={startDate}
              onChange={setStartDate}
            />
          </div>

          <div>
            <label
              htmlFor="filter-end"
              className="mb-1 block text-xs font-semibold text-[#6B7280]"
            >
              Sampai Tanggal (WIB)
            </label>
            <DatePicker
              id="filter-end"
              allowClear
              compact
              placeholder="Pilih tanggal"
              value={endDate}
              onChange={setEndDate}
            />
          </div>

          <div>
            <label
              htmlFor="filter-wallet"
              className="mb-1 block text-xs font-semibold text-[#6B7280]"
            >
              Dompet
            </label>
            <WalletPicker
              id="filter-wallet"
              allowAll
              compact
              wallets={wallets}
              value={walletId}
              onChange={setWalletId}
              title="Filter Dompet"
            />
          </div>

          <div>
            <label
              htmlFor="filter-category"
              className="mb-1 block text-xs font-semibold text-[#6B7280]"
            >
              Kategori
            </label>
            <OptionPicker
              id="filter-category"
              compact
              title="Filter Kategori"
              value={categoryId}
              onChange={setCategoryId}
              options={[
                { value: "all", label: "Semua Kategori" },
                ...categories.map((c) => ({
                  value: c.id,
                  label: c.name,
                  description: c.type === "income" ? "Pemasukan" : "Pengeluaran",
                  dotColor: c.color,
                  iconName: c.icon,
                })),
              ]}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="filter-type"
                className="mb-1 block text-xs font-semibold text-[#6B7280]"
              >
                Jenis
              </label>
              <OptionPicker
                id="filter-type"
                compact
                title="Jenis Transaksi"
                value={type}
                onChange={setType}
                options={[
                  { value: "all", label: "Semua" },
                  { value: "expense", label: "Keluar", dotColor: "#C2410C" },
                  { value: "income", label: "Masuk", dotColor: "#047857" },
                  { value: "transfer", label: "Transfer", dotColor: "#5E48E8" },
                ]}
              />
            </div>
            <div>
              <label
                htmlFor="filter-source"
                className="mb-1 block text-xs font-semibold text-[#6B7280]"
              >
                Sumber
              </label>
              <OptionPicker
                id="filter-source"
                compact
                title="Sumber Pencatatan"
                value={source}
                onChange={setSource}
                options={[
                  { value: "all", label: "Semua" },
                  { value: "manual", label: "Manual" },
                  { value: "receipt_scan", label: "Scan Nota" },
                  { value: "notification", label: "Notifikasi" },
                  { value: "recurring", label: "Rutin" },
                ]}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Filtered Summary Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#EAECF0] bg-white px-3.5 py-2.5 sm:px-4 sm:py-3 md:rounded-xl">
          <p className="text-[11px] font-medium text-[#6B7280] sm:text-xs">
            Jumlah Transaksi
          </p>
          <p className="mt-0.5 text-base font-bold tabular-nums text-[#111827] sm:mt-1 sm:text-lg">
            {totalCount}
          </p>
        </div>
        <div className="rounded-2xl border border-[#EAECF0] bg-white px-3.5 py-2.5 sm:px-4 sm:py-3 md:rounded-xl">
          <p className="text-[11px] font-medium text-[#6B7280] sm:text-xs">
            Total Pemasukan
          </p>
          <p className="mt-0.5 truncate text-base font-bold tabular-nums text-[#047857] sm:mt-1 sm:text-lg">
            {formatRupiah(summary.totalIncome)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#EAECF0] bg-white px-3.5 py-2.5 sm:px-4 sm:py-3 md:rounded-xl">
          <p className="text-[11px] font-medium text-[#6B7280] sm:text-xs">
            Total Pengeluaran
          </p>
          <p className="mt-0.5 truncate text-base font-bold tabular-nums text-[#C2410C] sm:mt-1 sm:text-lg">
            {formatRupiah(summary.totalExpense)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#EAECF0] bg-white px-3.5 py-2.5 sm:px-4 sm:py-3 md:rounded-xl">
          <p className="text-[11px] font-medium text-[#6B7280] sm:text-xs">
            Total Transfer
          </p>
          <p className="mt-0.5 truncate text-base font-bold tabular-nums text-[#B45309] sm:mt-1 sm:text-lg">
            {formatRupiah(summary.totalTransfer)}
          </p>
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
            onClick={loadTransactions}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#C2410C] bg-white px-3 py-1.5 text-xs font-semibold text-[#C2410C]"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Coba Lagi</span>
          </button>
        </div>
      )}

      {/* Transactions List */}
      <section
        aria-label="Daftar transaksi"
        className="overflow-hidden rounded-2xl border border-[#EAECF0] bg-white md:rounded-xl"
      >
        {loading ? (
          <div
            role="status"
            className="p-8 text-center text-sm text-[#6B7280]"
          >
            Memuat riwayat transaksi...
          </div>
        ) : transactions.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-semibold text-[#111827]">
              {hasCustomFilter
                ? "Tidak ada transaksi yang cocok dengan filter"
                : "Belum ada transaksi pada bulan ini"}
            </p>
            <p className="mt-1 text-xs text-[#6B7280]">
              {hasCustomFilter
                ? "Ubah kata kunci pencarian atau reset filter untuk melihat transaksi lainnya."
                : "Tekan tombol + di bilah bawah untuk mencatat pemasukan, pengeluaran, atau transfer."}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {hasCustomFilter && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-xs font-semibold text-[#111827] hover:bg-[#F8F9FB]"
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Reset Filter</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => openTransactionModal()}
                className="hidden min-h-[44px] items-center gap-1.5 rounded-lg bg-[#5E48E8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4C37D6] md:inline-flex"
              >
                <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                <span>Catat Transaksi</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile Compact List (< md) */}
            <ul className="divide-y divide-[#F3F4F6] md:hidden">
              {transactions.map((tx) => (
                <li key={tx.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedTx(tx)}
                    className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors active:bg-[#F8F9FC]"
                  >
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                        tx.type === "income"
                          ? "bg-[#ECFDF5] text-[#047857]"
                          : tx.type === "transfer"
                          ? "bg-[#F3F1FF] text-[#4C37D6]"
                          : "bg-[#FFF7ED] text-[#C2410C]"
                      }`}
                    >
                      {tx.type === "transfer" ? (
                        <ArrowRightLeft
                          className="h-4 w-4"
                          strokeWidth={1.85}
                          aria-hidden="true"
                        />
                      ) : (
                        <CategoryIcon name={tx.categoryIcon} className="h-4 w-4" />
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-[14px] font-semibold text-[#111827]">
                          {tx.title}
                        </p>
                        {tx.items.length > 0 && (
                          <span className="shrink-0 rounded bg-[#F3F1FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#4C37D6]">
                            {tx.items.length} item
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#6B7280]">
                        {tx.type === "transfer"
                          ? `${tx.walletName} ke ${tx.targetWalletName ?? "Dompet lain"}`
                          : `${tx.categoryName ?? (tx.items.length > 0 ? "Split Item" : "Tanpa Kategori")} · ${tx.walletName}`}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
                        {formatDisplayDateTimeWIB(tx.transactionDate)}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <div className="text-right">
                        <p
                          className={`text-[14px] font-bold tabular-nums ${
                            tx.type === "income"
                              ? "text-[#047857]"
                              : tx.type === "expense"
                              ? "text-[#C2410C]"
                              : "text-[#4C37D6]"
                          }`}
                        >
                          {formatSignedRupiah(tx.amount, tx.type)}
                        </p>
                        {tx.type === "transfer" && tx.adminFee > 0 && (
                          <p className="text-[10px] tabular-nums text-[#6B7280]">
                            Admin {formatRupiah(tx.adminFee)}
                          </p>
                        )}
                      </div>
                      <MoreVertical
                        className="h-4 w-4 text-[#9CA3AF]"
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                </li>
              ))}
            </ul>

            {/* Desktop Full Transaction Rows (>= md) */}
            <ul className="hidden divide-y divide-[#F3F4F6] md:block">
              {transactions.map((tx) => (
                <li key={tx.id} className="p-4 sm:px-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    {/* Left: Icon + Info */}
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                          tx.type === "income"
                            ? "bg-[#ECFDF5] text-[#047857]"
                            : tx.type === "transfer"
                            ? "bg-[#FFFBEB] text-[#B45309]"
                            : "bg-[#FFF7ED] text-[#C2410C]"
                        }`}
                      >
                        {tx.type === "transfer" ? (
                          <ArrowRightLeft
                            className="h-4 w-4"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ) : (
                          <CategoryIcon
                            name={tx.categoryIcon}
                            className="h-4 w-4"
                          />
                        )}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-sm font-bold text-[#111827]">
                            {tx.title}
                          </h2>
                          {tx.source !== "manual" && (
                            <span className="rounded bg-[#F3F4F6] px-1.5 py-0.5 text-[11px] font-medium text-[#6B7280]">
                              {TRANSACTION_SOURCE_LABELS[tx.source] ?? tx.source}
                            </span>
                          )}
                        </div>

                        <p className="mt-0.5 text-xs text-[#6B7280]">
                          {tx.type === "transfer"
                            ? `Transfer: ${tx.walletName} ke ${tx.targetWalletName ?? "Dompet lain"}`
                            : `${tx.categoryName ?? (tx.items.length > 0 ? "Split Kategori" : "Tanpa Kategori")} | ${tx.walletName}`}
                        </p>

                        <p className="mt-0.5 text-[11px] text-[#6B7280]">
                          {formatDisplayDateTimeWIB(tx.transactionDate)}
                        </p>

                        {tx.notes && (
                          <p className="mt-1.5 text-xs text-[#6B7280]">
                            Catatan: {tx.notes}
                          </p>
                        )}

                        {/* Split Items Breakdown */}
                        {tx.items.length > 0 && (
                          <div className="mt-2.5 rounded-lg border border-[#F3F4F6] bg-[#F8F9FB] p-2.5">
                            <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#111827]">
                              <Layers className="h-3.5 w-3.5 text-[#5E48E8]" strokeWidth={1.75} aria-hidden="true" />
                              Rincian Split Item ({tx.items.length})
                            </p>
                            <ul className="space-y-1 text-xs">
                              {tx.items.map((item, idx) => (
                                <li
                                  key={`${tx.id}-item-${idx}`}
                                  className="flex items-center justify-between gap-2 text-[#111827]"
                                >
                                  <span className="truncate">
                                    {item.name}
                                    {item.categoryName && (
                                      <span className="text-[#6B7280]">
                                        {" "}
                                        ({item.categoryName})
                                      </span>
                                    )}
                                  </span>
                                  <span className="shrink-0 font-semibold tabular-nums">
                                    {formatRupiah(item.amount)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right: Amount + Edit/Delete */}
                    <div className="flex items-center justify-between gap-3 border-t border-[#F3F4F6] pt-2.5 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
                      <div className="sm:text-right">
                        <p
                          className={`text-base font-bold tabular-nums ${
                            tx.type === "income"
                              ? "text-[#047857]"
                              : tx.type === "expense"
                              ? "text-[#C2410C]"
                              : "text-[#B45309]"
                          }`}
                        >
                          {formatSignedRupiah(tx.amount, tx.type)}
                        </p>
                        {tx.type === "transfer" && tx.adminFee > 0 && (
                          <p className="text-[11px] tabular-nums text-[#6B7280]">
                            Biaya admin: {formatRupiah(tx.adminFee)}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            openTransactionModal({ editTransaction: tx })
                          }
                          aria-label={`Ubah transaksi ${tx.title}`}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#EAECF0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#F8F9FB]"
                        >
                          <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === tx.id}
                          onClick={() => handleDelete(tx)}
                          aria-label={`Hapus transaksi ${tx.title}`}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#FED7AA] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#C2410C] hover:bg-[#FFF7ED] disabled:opacity-60"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>{deletingId === tx.id ? "..." : "Hapus"}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {/* Mobile Transaction Detail & Actions Bottom Sheet */}
      {selectedTx && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-[#111827]/45 backdrop-blur-[1px] md:hidden"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedTx(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tx-detail-sheet-title"
            className="max-h-[85dvh] w-full overflow-y-auto rounded-t-[28px] border-t border-[#EAECF0] bg-white px-5 pt-3"
            style={{
              paddingBottom:
                "calc(1.25rem + env(safe-area-inset-bottom, 0px))",
            }}
          >
            <div
              aria-hidden="true"
              className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-[#D1D5DB]"
            />

            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                    selectedTx.type === "income"
                      ? "bg-[#ECFDF5] text-[#047857]"
                      : selectedTx.type === "transfer"
                      ? "bg-[#F3F1FF] text-[#4C37D6]"
                      : "bg-[#FFF7ED] text-[#C2410C]"
                  }`}
                >
                  {selectedTx.type === "transfer" ? (
                    <ArrowRightLeft className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <CategoryIcon
                      name={selectedTx.categoryIcon}
                      className="h-5 w-5"
                    />
                  )}
                </span>
                <div className="min-w-0">
                  <h2
                    id="tx-detail-sheet-title"
                    className="truncate text-base font-bold text-[#111827]"
                  >
                    {selectedTx.title}
                  </h2>
                  <p className="text-xs text-[#6B7280]">
                    {TRANSACTION_SOURCE_LABELS[selectedTx.source] ??
                      selectedTx.source}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                aria-label="Tutup detail transaksi"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F3F4F6] text-[#6B7280]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 rounded-2xl border border-[#EAECF0] bg-[#F8F9FC] p-4">
              <p className="text-[11px] font-medium text-[#6B7280]">Nominal</p>
              <p
                className={`mt-0.5 text-2xl font-bold tabular-nums ${
                  selectedTx.type === "income"
                    ? "text-[#047857]"
                    : selectedTx.type === "expense"
                    ? "text-[#C2410C]"
                    : "text-[#4C37D6]"
                }`}
              >
                {formatSignedRupiah(selectedTx.amount, selectedTx.type)}
              </p>

              <div className="mt-3 space-y-2 border-t border-[#EAECF0] pt-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[#6B7280]">
                    <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Dompet</span>
                  </span>
                  <span className="font-semibold text-[#111827]">
                    {selectedTx.type === "transfer"
                      ? `${selectedTx.walletName} ke ${selectedTx.targetWalletName ?? "Dompet lain"}`
                      : selectedTx.walletName}
                  </span>
                </div>
                {selectedTx.type !== "transfer" && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6B7280]">Kategori</span>
                    <span className="font-semibold text-[#111827]">
                      {selectedTx.categoryName ??
                        (selectedTx.items.length > 0
                          ? "Split Kategori"
                          : "Tanpa Kategori")}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[#6B7280]">
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Waktu (WIB)</span>
                  </span>
                  <span className="font-semibold text-[#111827]">
                    {formatDisplayDateTimeWIB(selectedTx.transactionDate)}
                  </span>
                </div>
                {selectedTx.type === "transfer" && selectedTx.adminFee > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6B7280]">Biaya Admin</span>
                    <span className="font-semibold tabular-nums text-[#111827]">
                      {formatRupiah(selectedTx.adminFee)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {selectedTx.notes && (
              <div className="mt-3 rounded-2xl border border-[#EAECF0] bg-white p-3.5 text-xs">
                <p className="font-semibold text-[#6B7280]">Catatan</p>
                <p className="mt-1 leading-relaxed text-[#111827]">
                  {selectedTx.notes}
                </p>
              </div>
            )}

            {selectedTx.items.length > 0 && (
              <div className="mt-3 rounded-2xl border border-[#EAECF0] bg-white p-3.5 text-xs">
                <p className="mb-2 flex items-center gap-1.5 font-semibold text-[#111827]">
                  <Layers className="h-3.5 w-3.5 text-[#5E48E8]" aria-hidden="true" />
                  <span>Rincian Split Item ({selectedTx.items.length})</span>
                </p>
                <ul className="space-y-1.5">
                  {selectedTx.items.map((item, idx) => (
                    <li
                      key={`${selectedTx.id}-sheet-item-${idx}`}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="truncate text-[#374151]">
                        {item.name}
                        {item.categoryName ? ` (${item.categoryName})` : ""}
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums text-[#111827]">
                        {formatRupiah(item.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const txToEdit = selectedTx;
                  setSelectedTx(null);
                  openTransactionModal({ editTransaction: txToEdit });
                }}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-[#5E48E8] px-4 py-2.5 text-sm font-semibold text-white active:bg-[#4C37D6]"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                disabled={deletingId === selectedTx.id}
                onClick={async () => {
                  const txToDelete = selectedTx;
                  await handleDelete(txToDelete);
                  setSelectedTx(null);
                }}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-sm font-semibold text-[#B91C1C] disabled:opacity-60"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>
                  {deletingId === selectedTx.id ? "Menghapus..." : "Hapus"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TransactionsPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-[#EAECF0] bg-white p-8 text-center text-sm text-[#6B7280]">
          Memuat riwayat transaksi...
        </div>
      }
    >
      <TransactionsContent />
    </Suspense>
  );
}
