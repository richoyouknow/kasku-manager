"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  ArrowRightLeft,
  Calendar,
  ChevronRight,
  Layers,
  MessageSquareText,
  MoreVertical,
  PieChart as PieChartIcon,
  Plus,
  RefreshCw,
  ScanLine,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAppActions } from "@/components/AppShell";
import { MonthPicker } from "@/components/MonthPicker";
import { CategoryIcon } from "@/lib/category-icons";
import { fetchJsonCached, getCachedApi } from "@/lib/client-cache";
import {
  formatDisplayDateTimeWIB,
  formatMonthInputWIB,
} from "@/lib/date";
import { formatRupiah, formatSignedRupiah } from "@/lib/format";
import { DashboardDTO } from "@/lib/types";

type CashFlowPeriod = "daily" | "weekly" | "6m" | "12m";
type DistributionTab = "wallets" | "categories";

function formatCompactAxisRupiah(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000_000) {
    return `${sign}Rp${(abs / 1_000_000_000).toFixed(1)}M`;
  }
  if (abs >= 1_000_000) {
    const jt = abs / 1_000_000;
    return `${sign}Rp${Number.isInteger(jt) ? jt : jt.toFixed(1)}jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp${Math.round(abs / 1_000)}rb`;
  }
  return `${sign}Rp${abs}`;
}

function MiniSparkline({
  values,
  color,
}: {
  values: number[];
  color: "#10B981" | "#F97316";
}) {
  const gradientId = useId();
  const points = values.length >= 2 ? values : [0, 0];
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min;
  const width = 84;
  const height = 38;
  const padY = 5;
  const usableH = height - padY * 2;

  const coords = points.map((v, idx) => {
    const x = (idx / (points.length - 1)) * width;
    const norm = range > 0 ? (v - min) / range : 0.5;
    const y = height - padY - norm * usableH;
    return { x, y };
  });

  // Smooth cubic bezier path
  const linePath = coords.reduce((acc, pt, idx) => {
    if (idx === 0) return `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
    const prev = coords[idx - 1];
    const cx = ((prev.x + pt.x) / 2).toFixed(1);
    return `${acc} C ${cx} ${prev.y.toFixed(1)}, ${cx} ${pt.y.toFixed(1)}, ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
  }, "");

  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.22" />
          <stop offset="100%" stopColor={color} stopOpacity="0.01" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradientId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface CashFlowTooltipProps {
  active?: boolean;
  payload?: Array<{
    dataKey?: string;
    value?: number;
    payload?: {
      fullLabel?: string;
      income: number;
      expense: number;
      net: number;
      transactionCount?: number;
    };
  }>;
}

function CashFlowTooltip({ active, payload }: CashFlowTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="min-w-[196px] rounded-xl border border-[#EAECF0] bg-white p-3 shadow-[0_8px_24px_rgba(17,24,39,0.08)]">
      <div className="flex items-center justify-between gap-3 border-b border-[#F3F4F6] pb-1.5">
        <p className="text-xs font-semibold text-[#111827]">
          {point.fullLabel}
        </p>
        {typeof point.transactionCount === "number" && (
          <span className="text-[11px] font-medium tabular-nums text-[#6B7280]">
            {point.transactionCount} tx
          </span>
        )}
      </div>
      <div className="mt-2 space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-[#6B7280]">
            <span className="h-2 w-2 rounded-full bg-[#10B981]" />
            Pemasukan
          </span>
          <span className="font-semibold tabular-nums text-[#111827]">
            {formatRupiah(point.income)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-[#6B7280]">
            <span className="h-2 w-2 rounded-full bg-[#F97316]" />
            Pengeluaran
          </span>
          <span className="font-semibold tabular-nums text-[#111827]">
            {formatRupiah(point.expense)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-[#F3F4F6] pt-1.5">
          <span className="text-[#6B7280]">Selisih</span>
          <span
            className={`font-semibold tabular-nums ${
              point.net >= 0 ? "text-[#047857]" : "text-[#C2410C]"
            }`}
          >
            {point.net > 0 ? "+" : ""}
            {formatRupiah(point.net)}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { openTransactionModal, refreshTick } = useAppActions();
  const [monthKey, setMonthKey] = useState<string>(() => formatMonthInputWIB());
  const [period, setPeriod] = useState<CashFlowPeriod>("6m");
  const [selectedWeekKey, setSelectedWeekKey] = useState<string | null>(null);
  const [showDailyList, setShowDailyList] = useState(false);
  const [onlyActiveDays, setOnlyActiveDays] = useState(true);
  const [distTab, setDistTab] = useState<DistributionTab>("wallets");
  const [data, setData] = useState<DashboardDTO | null>(() =>
    getCachedApi<DashboardDTO>(`/api/dashboard?month=${encodeURIComponent(formatMonthInputWIB())}`)
  );
  const [loading, setLoading] = useState<boolean>(() => !data);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    const url = `/api/dashboard?month=${encodeURIComponent(monthKey)}`;
    const cached = getCachedApi<DashboardDTO>(url);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await fetchJsonCached<DashboardDTO & { error?: string }>(url);
      if (!res.ok) {
        setError(res.data?.error || "Gagal memuat ringkasan keuangan.");
        return;
      }
      setData(res.data);
    } catch {
      if (!cached) {
        setError("Tidak dapat terhubung ke server untuk memuat dashboard.");
      }
    } finally {
      setLoading(false);
    }
  }, [monthKey]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, refreshTick]);

  useEffect(() => {
    setSelectedWeekKey(null);
  }, [monthKey]);

  // Real chart series derived from backend data
  const activeCashFlowSeries = useMemo(() => {
    if (!data) return [];
    if (period === "12m") return data.cashFlow12Months;
    if (period === "weekly") return data.cashFlowWeekly;
    if (period === "daily") return data.cashFlowDaily;
    return data.cashFlow12Months.slice(-6);
  }, [data, period]);

  const hasCashFlowData = useMemo(
    () => activeCashFlowSeries.some((p) => p.income > 0 || p.expense > 0),
    [activeCashFlowSeries]
  );

  const selectedWeek = useMemo(() => {
    if (!data || !selectedWeekKey) return null;
    return data.cashFlowWeekly.find((w) => w.key === selectedWeekKey) ?? null;
  }, [data, selectedWeekKey]);

  const dailyRowsInfo = useMemo(() => {
    if (!data) {
      return { activeCount: 0, totalDays: 0, rows: [] as typeof data extends null ? never : DashboardDTO["cashFlowDaily"] };
    }
    const base = selectedWeek && selectedWeek.startDay && selectedWeek.endDay
      ? data.cashFlowDaily.filter(
          (d) =>
            (d.startDay ?? 0) >= selectedWeek.startDay! &&
            (d.startDay ?? 0) <= selectedWeek.endDay!
        )
      : data.cashFlowDaily;

    const activeOnly = base.filter(
      (d) => d.income > 0 || d.expense > 0 || d.transactionCount > 0
    );
    const useActive = onlyActiveDays && activeOnly.length > 0;
    const rows = [...(useActive ? activeOnly : base)].reverse();
    return {
      activeCount: activeOnly.length,
      totalDays: base.length,
      showingActiveOnly: useActive,
      rows,
    };
  }, [data, selectedWeek, onlyActiveDays]);

  const isDailyPanelOpen =
    period === "daily" ||
    (period === "weekly" && selectedWeek !== null) ||
    showDailyList;

  // Real sparkline series (last 6 months)
  const sparklines = useMemo(() => {
    const six = data?.cashFlow12Months.slice(-6) ?? [];
    const income = six.map((p) => p.income);
    const expense = six.map((p) => p.expense);
    const savingsRateSeries = six.map((p) =>
      p.income > 0 ? Math.max(-100, ((p.income - p.expense) / p.income) * 100) : 0
    );

    // Reconstruct 6-month balance trajectory backwards from current totalBalance
    const currentTotal = data?.totalBalance ?? 0;
    const balanceReversed: number[] = [currentTotal];
    let running = currentTotal;
    for (let i = six.length - 1; i > 0; i -= 1) {
      running = running - six[i].net;
      balanceReversed.push(running);
    }
    const balance = balanceReversed.reverse();

    return { balance, income, expense, savingsRateSeries };
  }, [data]);

  const distributionData = useMemo(() => {
    if (!data) return { total: 0, slices: [] as Array<{ id: string; name: string; amount: number; percentage: number; color: string }> };

    if (distTab === "wallets") {
      const slices = data.walletAllocation.map((w) => ({
        id: w.id,
        name: w.name,
        amount: w.balance,
        percentage: w.percentage,
        color: w.color,
      }));
      const total = slices.reduce((sum, s) => sum + s.amount, 0);
      return { total, slices };
    }

    const slices = data.expenseByCategory.map((c, idx) => ({
      id: c.categoryId ?? `${c.name}-${idx}`,
      name: c.name,
      amount: c.amount,
      percentage: c.percentage,
      color: c.color,
    }));
    return { total: data.monthlyExpense, slices };
  }, [data, distTab]);

  return (
    <div className="space-y-4 md:space-y-5">
      {/* Desktop Content Greeting & Period Controls */}
      <div className="hidden flex-col gap-3 md:flex md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
            Ringkasan Keuangan
          </h1>
          <p className="mt-0.5 text-[13px] text-[#6B7280]">
            {data
              ? `Laporan arus kas dan saldo periode ${data.monthLabel} (WIB)`
              : "Pantau saldo, pemasukan, dan pengeluaran Anda secara langsung."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2">
            <label
              htmlFor="dashboard-month-desktop"
              className="text-xs font-medium text-[#6B7280]"
            >
              Periode
            </label>
            <MonthPicker
              id="dashboard-month-desktop"
              value={monthKey}
              onChange={(val) => setMonthKey(val || formatMonthInputWIB())}
              variant="light"
              ariaLabel="Pilih periode bulan"
            />
          </div>
        </div>
      </div>

      {/* Mobile Compact Month Pill when loading/error before hero loads */}
      {!data && (
        <div className="flex items-center justify-between gap-2 md:hidden">
          <h1 className="text-lg font-bold tracking-tight text-[#111827]">
            Ringkasan Keuangan
          </h1>
          <MonthPicker
            value={monthKey}
            onChange={(val) => setMonthKey(val || formatMonthInputWIB())}
            variant="light"
            ariaLabel="Pilih periode bulan"
          />
        </div>
      )}

      {/* Loading State */}
      {loading && !data && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-[#EAECF0] bg-white p-8 text-center text-sm text-[#6B7280]"
        >
          Memuat ringkasan saldo dan arus kas periode ini...
        </div>
      )}

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm text-[#B91C1C] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">Gagal memuat data dashboard</p>
              <p className="mt-0.5 text-xs">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadDashboard}
            className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-[#FCA5A5] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Coba Lagi</span>
          </button>
        </div>
      )}

      {data && (
        <>
          {/* Auto-processed recurring notice */}
          {data.autoProcessedRecurringCount > 0 && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-xs font-medium text-[#047857]"
            >
              <span>
                {data.autoProcessedRecurringCount} jadwal transaksi berulang
                yang jatuh tempo hari ini telah dicatat otomatis.
              </span>
              <Link
                href="/recurring"
                className="font-semibold underline hover:text-[#065F46]"
              >
                Lihat Jadwal Rutin
              </Link>
            </div>
          )}

          {/* MOBILE HERO SUMMARY CARD + QUICK ACCESS STRIP */}
          <section
            aria-label="Ringkasan saldo dan arus kas mobile"
            className="space-y-3.5 md:hidden"
          >
            <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#6D56F5] via-[#5E48E8] to-[#4A36C8] p-5 text-white shadow-[0_14px_32px_rgba(94,72,232,0.24)]">
              <div className="flex items-center justify-between gap-2">
                <MonthPicker
                  id="dashboard-month-mobile"
                  value={monthKey}
                  onChange={(val) => setMonthKey(val || formatMonthInputWIB())}
                  variant="hero"
                  ariaLabel="Pilih periode bulan"
                />
                <Link
                  href="/wallets"
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-white/25"
                >
                  <span>Dompet</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              <div className="mt-4 text-center">
                <p className="text-xs font-medium text-white/80">Total Saldo</p>
                <p className="mt-1 truncate text-3xl font-bold tracking-tight tabular-nums text-white">
                  {formatRupiah(data.totalBalance)}
                </p>
                <p className="mt-1 text-[11px] font-medium text-white/80">
                  {data.wallets.filter((w) => w.includeInTotal).length} dompet
                  {" · "}Bebas {formatCompactAxisRupiah(data.freeBalance)}
                </p>
              </div>

              <div className="mt-4 grid grid-cols-3 divide-x divide-white/15 rounded-2xl bg-white/12 py-3 text-center backdrop-blur-sm">
                <Link href="/transactions?type=income" className="min-w-0 px-2">
                  <p className="text-[11px] font-medium text-white/75">
                    Pemasukan
                  </p>
                  <p className="mt-0.5 truncate text-sm font-bold tabular-nums text-white">
                    {formatCompactAxisRupiah(data.monthlyIncome)}
                  </p>
                  <p className="mt-0.5 truncate text-[10px] font-medium tabular-nums text-emerald-200">
                    {data.incomeChangePct !== null
                      ? `${data.incomeChangePct > 0 ? "+" : ""}${data.incomeChangePct}% bln lalu`
                      : "Bulan ini"}
                  </p>
                </Link>

                <Link href="/transactions?type=expense" className="min-w-0 px-2">
                  <p className="text-[11px] font-medium text-white/75">
                    Pengeluaran
                  </p>
                  <p className="mt-0.5 truncate text-sm font-bold tabular-nums text-white">
                    {formatCompactAxisRupiah(data.monthlyExpense)}
                  </p>
                  <p className="mt-0.5 truncate text-[10px] font-medium tabular-nums text-orange-200">
                    {data.expenseChangePct !== null
                      ? `${data.expenseChangePct > 0 ? "+" : ""}${data.expenseChangePct}% bln lalu`
                      : "Bulan ini"}
                  </p>
                </Link>

                <Link href="/goals" className="min-w-0 px-2">
                  <p className="text-[11px] font-medium text-white/75">
                    Tabungan
                  </p>
                  <p className="mt-0.5 truncate text-sm font-bold tabular-nums text-white">
                    {data.savingsRate !== null
                      ? `${data.savingsRate}%`
                      : formatCompactAxisRupiah(data.monthlyNet)}
                  </p>
                  <p className="mt-0.5 truncate text-[10px] font-medium text-white/80">
                    {data.savingsRate !== null ? "Rasio" : "Selisih"}
                  </p>
                </Link>
              </div>
            </div>

            {/* Mobile Quick Access Strip */}
            <div className="grid grid-cols-4 gap-2">
              <Link
                href="/scan"
                className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#EAECF0] bg-white px-2 py-2.5 text-center shadow-[0_1px_3px_rgba(16,24,40,0.03)] active:bg-[#F8F9FC]"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3F1FF] text-[#5E48E8]">
                  <ScanLine className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                </span>
                <span className="text-[11px] font-semibold text-[#111827]">
                  Scan Nota
                </span>
              </Link>

              <Link
                href="/wallets"
                className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#EAECF0] bg-white px-2 py-2.5 text-center shadow-[0_1px_3px_rgba(16,24,40,0.03)] active:bg-[#F8F9FC]"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]">
                  <Wallet className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                </span>
                <span className="text-[11px] font-semibold text-[#111827]">
                  Dompet
                </span>
              </Link>

              <Link
                href="/budgets"
                className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#EAECF0] bg-white px-2 py-2.5 text-center shadow-[0_1px_3px_rgba(16,24,40,0.03)] active:bg-[#F8F9FC]"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFF7ED] text-[#EA580C]">
                  <PieChartIcon className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                </span>
                <span className="text-[11px] font-semibold text-[#111827]">
                  Anggaran
                </span>
              </Link>

              <Link
                href="/ai-assistant"
                className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#EAECF0] bg-white px-2 py-2.5 text-center shadow-[0_1px_3px_rgba(16,24,40,0.03)] active:bg-[#F8F9FC]"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#059669]">
                  <MessageSquareText className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                </span>
                <span className="text-[11px] font-semibold text-[#111827]">
                  Asisten AI
                </span>
              </Link>
            </div>
          </section>

          {/* BARIS 1 (DESKTOP): 4-Column Responsive KPI Cards */}
          <section
            aria-label="Ringkasan metrik keuangan utama"
            className="hidden grid-cols-1 gap-4 sm:grid-cols-2 md:grid xl:grid-cols-4"
          >
            {/* KPI 1: Total Saldo */}
            <div className="flex flex-col justify-between rounded-xl border border-[#EAECF0] bg-white p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-[#6B7280]">
                  Total Saldo
                </span>
                <Link
                  href="/wallets"
                  aria-label="Kelola dompet"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#9CA3AF] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827]"
                >
                  <MoreVertical className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
              <div className="mt-4 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xl font-bold tracking-tight tabular-nums text-[#111827] sm:text-[22px]">
                    {formatRupiah(data.totalBalance)}
                  </p>
                  <p className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-[#6B7280]">
                    <span className="font-semibold tabular-nums text-[#047857]">
                      {data.wallets.filter((w) => w.includeInTotal).length} dompet
                    </span>
                    <span className="truncate">
                      · Bebas {formatCompactAxisRupiah(data.freeBalance)}
                    </span>
                  </p>
                </div>
                <MiniSparkline values={sparklines.balance} color="#10B981" />
              </div>
            </div>

            {/* KPI 2: Pemasukan */}
            <div className="flex flex-col justify-between rounded-xl border border-[#EAECF0] bg-white p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-[#6B7280]">
                  Pemasukan
                </span>
                <Link
                  href="/transactions?type=income"
                  aria-label="Lihat transaksi pemasukan"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#9CA3AF] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827]"
                >
                  <MoreVertical className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
              <div className="mt-4 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xl font-bold tracking-tight tabular-nums text-[#111827] sm:text-[22px]">
                    {formatRupiah(data.monthlyIncome)}
                  </p>
                  <div className="mt-1.5 flex items-center gap-1 text-[11px]">
                    {data.incomeChangePct !== null ? (
                      <>
                        {data.incomeChangePct >= 0 ? (
                          <TrendingUp
                            className="h-3.5 w-3.5 shrink-0 text-[#10B981]"
                            aria-hidden="true"
                          />
                        ) : (
                          <TrendingDown
                            className="h-3.5 w-3.5 shrink-0 text-[#F97316]"
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={`font-semibold tabular-nums ${
                            data.incomeChangePct >= 0
                              ? "text-[#047857]"
                              : "text-[#C2410C]"
                          }`}
                        >
                          {data.incomeChangePct > 0 ? "+" : ""}
                          {data.incomeChangePct}%
                        </span>
                        <span className="truncate text-[#6B7280]">
                          vs bulan lalu
                        </span>
                      </>
                    ) : (
                      <span className="truncate text-[#6B7280]">
                        Tercatat di {data.monthLabel}
                      </span>
                    )}
                  </div>
                </div>
                <MiniSparkline values={sparklines.income} color="#10B981" />
              </div>
            </div>

            {/* KPI 3: Pengeluaran */}
            <div className="flex flex-col justify-between rounded-xl border border-[#EAECF0] bg-white p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-[#6B7280]">
                  Pengeluaran
                </span>
                <Link
                  href="/transactions?type=expense"
                  aria-label="Lihat transaksi pengeluaran"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#9CA3AF] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827]"
                >
                  <MoreVertical className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
              <div className="mt-4 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xl font-bold tracking-tight tabular-nums text-[#111827] sm:text-[22px]">
                    {formatRupiah(data.monthlyExpense)}
                  </p>
                  <div className="mt-1.5 flex items-center gap-1 text-[11px]">
                    {data.expenseChangePct !== null ? (
                      <>
                        {data.expenseChangePct > 0 ? (
                          <TrendingUp
                            className="h-3.5 w-3.5 shrink-0 text-[#F97316]"
                            aria-hidden="true"
                          />
                        ) : (
                          <TrendingDown
                            className="h-3.5 w-3.5 shrink-0 text-[#10B981]"
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={`font-semibold tabular-nums ${
                            data.expenseChangePct > 0
                              ? "text-[#C2410C]"
                              : "text-[#047857]"
                          }`}
                        >
                          {data.expenseChangePct > 0 ? "+" : ""}
                          {data.expenseChangePct}%
                        </span>
                        <span className="truncate text-[#6B7280]">
                          vs bulan lalu
                        </span>
                      </>
                    ) : (
                      <span className="truncate text-[#6B7280]">
                        {data.monthlyTransferAdminFees > 0
                          ? `Termasuk admin ${formatCompactAxisRupiah(data.monthlyTransferAdminFees)}`
                          : `${data.monthlyTransactionCount} transaksi bulan ini`}
                      </span>
                    )}
                  </div>
                </div>
                <MiniSparkline values={sparklines.expense} color="#F97316" />
              </div>
            </div>

            {/* KPI 4: Rasio Tabungan / Selisih Kas */}
            <div className="flex flex-col justify-between rounded-xl border border-[#EAECF0] bg-white p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-[#6B7280]">
                  Rasio Tabungan
                </span>
                <Link
                  href="/goals"
                  aria-label="Lihat target tabungan"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#9CA3AF] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827]"
                >
                  <MoreVertical className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
              <div className="mt-4 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xl font-bold tracking-tight tabular-nums text-[#111827] sm:text-[22px]">
                    {data.savingsRate !== null
                      ? `${data.savingsRate}%`
                      : formatRupiah(data.monthlyNet)}
                  </p>
                  <div className="mt-1.5 flex items-center gap-1 text-[11px]">
                    {data.savingsRateDiff !== null ? (
                      <>
                        {data.savingsRateDiff >= 0 ? (
                          <TrendingUp
                            className="h-3.5 w-3.5 shrink-0 text-[#10B981]"
                            aria-hidden="true"
                          />
                        ) : (
                          <TrendingDown
                            className="h-3.5 w-3.5 shrink-0 text-[#F97316]"
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={`font-semibold tabular-nums ${
                            data.savingsRateDiff >= 0
                              ? "text-[#047857]"
                              : "text-[#C2410C]"
                          }`}
                        >
                          {data.savingsRateDiff > 0 ? "+" : ""}
                          {data.savingsRateDiff}%
                        </span>
                        <span className="truncate text-[#6B7280]">
                          vs bulan lalu
                        </span>
                      </>
                    ) : (
                      <span className="truncate text-[#6B7280]">
                        {data.allocatedBalance > 0
                          ? `Target ${formatCompactAxisRupiah(data.allocatedBalance)}`
                          : `Selisih ${formatCompactAxisRupiah(data.monthlyNet)}`}
                      </span>
                    )}
                  </div>
                </div>
                <MiniSparkline
                  values={sparklines.savingsRateSeries}
                  color={
                    (data.savingsRate ?? data.monthlyNet) >= 0
                      ? "#10B981"
                      : "#F97316"
                  }
                />
              </div>
            </div>
          </section>

          {/* BARIS 2: Visualisasi Grafik (Grid Asimetris 2:1 -> 8:4) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Kolom Kiri (8/12): Cash Flow Smooth Area/Line Chart */}
            <section
              aria-labelledby="cashflow-chart-title"
              className="flex flex-col rounded-2xl border border-[#EAECF0] bg-white p-4 sm:p-5 md:rounded-xl lg:col-span-8"
            >
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2
                    id="cashflow-chart-title"
                    className="text-[15px] font-semibold text-[#111827]"
                  >
                    Ringkasan Arus Kas
                  </h2>
                  <p className="mt-0.5 text-xs text-[#6B7280]">
                    {period === "daily"
                      ? `Pemasukan dan pengeluaran harian pada ${data.monthLabel} (WIB)`
                      : period === "weekly"
                      ? `Arus kas per minggu pada ${data.monthLabel} (klik minggu untuk lihat hari-harinya)`
                      : "Perbandingan pemasukan dan pengeluaran per bulan (WIB)"}
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label="Filter periode grafik arus kas"
                  className="grid w-full grid-cols-4 items-center gap-0.5 rounded-full border border-[#EAECF0] bg-[#F3F4F6] p-1 text-[11px] sm:inline-flex sm:w-auto sm:text-xs"
                >
                  {(
                    [
                      { value: "daily", label: "Per Hari" },
                      { value: "weekly", label: "Per Minggu" },
                      { value: "6m", label: "6 Bulan" },
                      { value: "12m", label: "12 Bulan" },
                    ] as const
                  ).map((item) => {
                    const active = period === item.value;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setPeriod(item.value);
                          if (item.value !== "weekly") {
                            setSelectedWeekKey(null);
                          }
                        }}
                        className={`min-h-[34px] rounded-full px-2 py-1 text-center font-semibold transition-colors sm:px-3 ${
                          active
                            ? "bg-white text-[#111827] shadow-[0_1px_2px_rgba(16,24,40,0.08)]"
                            : "text-[#6B7280] hover:text-[#111827]"
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {!hasCashFlowData ? (
                <div className="flex flex-1 flex-col items-center justify-center rounded-xl bg-[#F8F9FB] px-6 py-12 text-center">
                  <p className="text-sm font-semibold text-[#111827]">
                    Belum ada data arus kas untuk periode ini
                  </p>
                  <p className="mt-1 max-w-xs text-xs text-[#6B7280]">
                    Catat transaksi pemasukan atau pengeluaran untuk menampilkan
                    grafik arus kas otomatis.
                  </p>
                </div>
              ) : (
                <>
                  <div className="h-[245px] w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={activeCashFlowSeries}
                        margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient
                            id="dashboardIncomeGrad"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stopColor="#10B981"
                              stopOpacity={0.16}
                            />
                            <stop
                              offset="100%"
                              stopColor="#10B981"
                              stopOpacity={0.0}
                            />
                          </linearGradient>
                          <linearGradient
                            id="dashboardExpenseGrad"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stopColor="#F97316"
                              stopOpacity={0.14}
                            />
                            <stop
                              offset="100%"
                              stopColor="#F97316"
                              stopOpacity={0.0}
                            />
                          </linearGradient>
                        </defs>
                        <CartesianGrid
                          vertical={false}
                          stroke="#F1F5F9"
                          strokeDasharray="3 3"
                        />
                        <XAxis
                          dataKey="label"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: "#6B7280", fontSize: 11 }}
                          dy={6}
                          interval={period === "daily" ? 2 : 0}
                        />
                        <YAxis
                          tickFormatter={formatCompactAxisRupiah}
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: "#6B7280", fontSize: 11 }}
                          width={64}
                        />
                        <Tooltip
                          content={<CashFlowTooltip />}
                          cursor={{
                            stroke: "#D1D5DB",
                            strokeWidth: 1,
                            strokeDasharray: "3 3",
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="income"
                          name="Pemasukan"
                          stroke="#10B981"
                          strokeWidth={2}
                          fill="url(#dashboardIncomeGrad)"
                          activeDot={{
                            r: 4.5,
                            fill: "#10B981",
                            stroke: "#FFFFFF",
                            strokeWidth: 2,
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="expense"
                          name="Pengeluaran"
                          stroke="#F97316"
                          strokeWidth={2}
                          fill="url(#dashboardExpenseGrad)"
                          activeDot={{
                            r: 4.5,
                            fill: "#F97316",
                            stroke: "#FFFFFF",
                            strokeWidth: 2,
                          }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Bottom Centered Legend + Daily Breakdown Toggle */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-5 text-xs font-medium text-[#6B7280]">
                      <span className="inline-flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                        Pemasukan
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-[#F97316]" />
                        Pengeluaran
                      </span>
                    </div>

                    {period !== "daily" && (
                      <button
                        type="button"
                        onClick={() => setShowDailyList((prev) => !prev)}
                        className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border border-[#EAECF0] bg-[#F8F9FB] px-2.5 py-1 text-[11px] font-semibold text-[#111827] transition-colors hover:bg-[#F3F4F6]"
                      >
                        <Calendar className="h-3.5 w-3.5 text-[#5E48E8]" aria-hidden="true" />
                        <span>
                          {isDailyPanelOpen
                            ? "Tutup rincian harian"
                            : `Lihat hari-hari (${data.monthLabel})`}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Weekly Interactive Summary Strip (when Per Minggu is active) */}
                  {period === "weekly" && data.cashFlowWeekly.length > 0 && (
                    <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[#F3F4F6] pt-3.5 sm:grid-cols-3 xl:grid-cols-5">
                      {data.cashFlowWeekly.map((week) => {
                        const isSelected = selectedWeekKey === week.key;
                        return (
                          <button
                            key={week.key}
                            type="button"
                            onClick={() =>
                              setSelectedWeekKey((cur) =>
                                cur === week.key ? null : week.key
                              )
                            }
                            aria-pressed={isSelected}
                            className={`rounded-xl border p-2.5 text-left transition-colors ${
                              isSelected
                                ? "border-[#5E48E8] bg-[#F3F1FF]"
                                : "border-[#EAECF0] bg-[#F8F9FB] hover:border-[#D1D5DB] hover:bg-white"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span
                                className={`text-[11px] font-semibold ${
                                  isSelected ? "text-[#4C37D6]" : "text-[#111827]"
                                }`}
                              >
                                {week.label}
                              </span>
                              <span className="text-[10px] font-medium tabular-nums text-[#6B7280]">
                                {week.transactionCount} tx
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] font-medium tabular-nums text-[#047857]">
                              +{formatCompactAxisRupiah(week.income).replace("Rp", "")}
                            </p>
                            <p className="text-[11px] font-medium tabular-nums text-[#C2410C]">
                              -{formatCompactAxisRupiah(week.expense).replace("Rp", "")}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Day-by-Day Breakdown List (Per Hari / Drill-down dari Minggu & Bulan) */}
                  {isDailyPanelOpen && (
                    <div className="mt-4 border-t border-[#EAECF0] pt-3.5">
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-xs font-semibold text-[#111827]">
                            {selectedWeek
                              ? `Rincian Harian: ${selectedWeek.fullLabel}`
                              : `Rincian Harian (${data.monthLabel})`}
                          </h3>
                          {selectedWeek && (
                            <button
                              type="button"
                              onClick={() => setSelectedWeekKey(null)}
                              className="rounded-md border border-[#EAECF0] bg-[#F8F9FB] px-2 py-0.5 text-[11px] font-semibold text-[#5E48E8] hover:bg-[#F3F1FF]"
                            >
                              Semua hari di bulan ini
                            </button>
                          )}
                        </div>

                        {dailyRowsInfo.activeCount > 0 && (
                          <div className="inline-flex rounded-lg border border-[#EAECF0] bg-[#F8F9FB] p-0.5 text-[11px]">
                            <button
                              type="button"
                              onClick={() => setOnlyActiveDays(true)}
                              className={`rounded-md px-2 py-0.5 font-semibold transition-colors ${
                                onlyActiveDays
                                  ? "bg-white text-[#111827] shadow-[0_1px_2px_rgba(16,24,40,0.06)]"
                                  : "text-[#6B7280] hover:text-[#111827]"
                              }`}
                            >
                              Ada transaksi ({dailyRowsInfo.activeCount})
                            </button>
                            <button
                              type="button"
                              onClick={() => setOnlyActiveDays(false)}
                              className={`rounded-md px-2 py-0.5 font-semibold transition-colors ${
                                !onlyActiveDays
                                  ? "bg-white text-[#111827] shadow-[0_1px_2px_rgba(16,24,40,0.06)]"
                                  : "text-[#6B7280] hover:text-[#111827]"
                              }`}
                            >
                              Semua ({dailyRowsInfo.totalDays})
                            </button>
                          </div>
                        )}
                      </div>

                      {dailyRowsInfo.rows.length === 0 ? (
                        <p className="rounded-lg bg-[#F8F9FB] px-3 py-4 text-center text-xs text-[#6B7280]">
                          Belum ada transaksi pada rentang hari ini.
                        </p>
                      ) : (
                        <div className="max-h-[230px] overflow-y-auto rounded-xl border border-[#EAECF0]">
                          <table className="w-full border-collapse text-left text-xs">
                            <thead className="sticky top-0 border-b border-[#EAECF0] bg-[#F9FAFB] text-[11px] text-[#6B7280]">
                              <tr>
                                <th scope="col" className="px-3.5 py-2 font-medium">
                                  Hari / Tanggal
                                </th>
                                <th
                                  scope="col"
                                  className="px-3 py-2 text-right font-medium"
                                >
                                  Masuk
                                </th>
                                <th
                                  scope="col"
                                  className="px-3 py-2 text-right font-medium"
                                >
                                  Keluar
                                </th>
                                <th
                                  scope="col"
                                  className="hidden px-3.5 py-2 text-right font-medium sm:table-cell"
                                >
                                  Selisih
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#F3F4F6] bg-white">
                              {dailyRowsInfo.rows.map((dayRow) => {
                                const hasTx = dayRow.transactionCount > 0;
                                return (
                                  <tr
                                    key={dayRow.key}
                                    className="transition-colors hover:bg-[#F8F9FB]"
                                  >
                                    <td className="px-3.5 py-2">
                                      <div className="flex items-center gap-2">
                                        {hasTx ? (
                                          <Link
                                            href={`/transactions?startDate=${dayRow.key}&endDate=${dayRow.key}`}
                                            className="font-semibold text-[#111827] hover:text-[#5E48E8] hover:underline"
                                          >
                                            {dayRow.fullLabel}
                                          </Link>
                                        ) : (
                                          <span className="text-[#6B7280]">
                                            {dayRow.fullLabel}
                                          </span>
                                        )}
                                        {hasTx && (
                                          <span className="rounded-full bg-[#F3F1FF] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#4C37D6]">
                                            {dayRow.transactionCount} tx
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="px-3 py-2 text-right font-semibold tabular-nums text-[#047857]">
                                      {dayRow.income > 0
                                        ? `+${formatRupiah(dayRow.income)}`
                                        : "-"}
                                    </td>
                                    <td className="px-3 py-2 text-right font-semibold tabular-nums text-[#C2410C]">
                                      {dayRow.expense > 0
                                        ? `-${formatRupiah(dayRow.expense)}`
                                        : "-"}
                                    </td>
                                    <td
                                      className={`hidden px-3.5 py-2 text-right font-semibold tabular-nums sm:table-cell ${
                                        dayRow.net > 0
                                          ? "text-[#047857]"
                                          : dayRow.net < 0
                                          ? "text-[#C2410C]"
                                          : "text-[#6B7280]"
                                      }`}
                                    >
                                      {dayRow.net === 0
                                        ? "Rp0"
                                        : `${dayRow.net > 0 ? "+" : ""}${formatRupiah(dayRow.net)}`}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </section>

            {/* Kolom Kanan (4/12): Semi-Donut Distribusi Dompet / Kategori */}
            <section
              aria-labelledby="distribution-heading"
              className="flex flex-col justify-between rounded-2xl border border-[#EAECF0] bg-white p-4 sm:p-5 md:rounded-xl lg:col-span-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="distribution-heading"
                  className="text-[15px] font-semibold text-[#111827]"
                >
                  {distTab === "wallets" ? "Alokasi Dompet" : "Kategori Keluar"}
                </h2>
                <div
                  role="tablist"
                  aria-label="Pilih mode distribusi"
                  className="inline-flex rounded-lg border border-[#EAECF0] bg-[#F8F9FB] p-0.5 text-[11px]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={distTab === "wallets"}
                    onClick={() => setDistTab("wallets")}
                    className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                      distTab === "wallets"
                        ? "bg-white text-[#111827] shadow-[0_1px_2px_rgba(16,24,40,0.06)]"
                        : "text-[#6B7280] hover:text-[#111827]"
                    }`}
                  >
                    Dompet
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={distTab === "categories"}
                    onClick={() => setDistTab("categories")}
                    className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                      distTab === "categories"
                        ? "bg-white text-[#111827] shadow-[0_1px_2px_rgba(16,24,40,0.06)]"
                        : "text-[#6B7280] hover:text-[#111827]"
                    }`}
                  >
                    Kategori
                  </button>
                </div>
              </div>

              {distributionData.slices.length === 0 ? (
                <div className="my-6 rounded-xl bg-[#F8F9FB] p-6 text-center">
                  <p className="text-xs font-semibold text-[#111827]">
                    {distTab === "wallets"
                      ? "Belum ada dompet bersaldo positif"
                      : `Belum ada pengeluaran di ${data.monthLabel}`}
                  </p>
                  <Link
                    href={distTab === "wallets" ? "/wallets" : "/transactions"}
                    className="mt-2 inline-flex text-xs font-semibold text-[#5E48E8] hover:underline"
                  >
                    {distTab === "wallets" ? "Kelola Dompet" : "Catat Pengeluaran"}
                  </Link>
                </div>
              ) : (
                <>
                  {/* Semi-Donut Gauge */}
                  <div className="relative mx-auto mt-2 h-[156px] w-full max-w-[260px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={distributionData.slices}
                          dataKey="amount"
                          nameKey="name"
                          cx="50%"
                          cy="84%"
                          startAngle={180}
                          endAngle={0}
                          innerRadius={64}
                          outerRadius={88}
                          paddingAngle={2.5}
                          cornerRadius={4}
                          stroke="#FFFFFF"
                          strokeWidth={2}
                        >
                          {distributionData.slices.map((slice) => (
                            <Cell key={slice.id} fill={slice.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(val) => formatRupiah(Number(val))}
                          contentStyle={{
                            borderRadius: "10px",
                            borderColor: "#EAECF0",
                            fontSize: "12px",
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-x-0 bottom-3 text-center">
                      <p className="text-[11px] font-medium text-[#6B7280]">
                        Total
                      </p>
                      <p className="mt-0.5 text-lg font-bold tracking-tight tabular-nums text-[#111827]">
                        {formatRupiah(distributionData.total)}
                      </p>
                    </div>
                  </div>

                  {/* Vertical Breakdown List */}
                  <ul className="mt-3 space-y-2.5 border-t border-[#F3F4F6] pt-3.5">
                    {distributionData.slices.slice(0, 5).map((slice) => (
                      <li
                        key={slice.id}
                        className="flex items-center justify-between gap-2 text-[13px]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            className="h-4 w-[3px] shrink-0 rounded-full"
                            style={{ backgroundColor: slice.color }}
                          />
                          <span className="truncate font-medium text-[#374151]">
                            {slice.name}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2.5">
                          <span className="hidden text-[11px] tabular-nums text-[#6B7280] xl:inline">
                            {formatCompactAxisRupiah(slice.amount)}
                          </span>
                          <span className="w-11 text-right font-semibold tabular-nums text-[#111827]">
                            {slice.percentage}%
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {distTab === "wallets" && data.excludedBalance !== 0 && (
                <p className="mt-3 border-t border-[#F3F4F6] pt-2.5 text-[11px] tabular-nums text-[#6B7280]">
                  Saldo dompet di luar total:{" "}
                  <strong className="font-semibold text-[#111827]">
                    {formatRupiah(data.excludedBalance)}
                  </strong>
                </p>
              )}
            </section>
          </div>

          {/* BARIS 3: Aktivitas Terbaru & Ringkasan/Pengingat (Grid Asimetris 2:1 -> 8:4) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Kolom Kiri (8/12): Tabel Transaksi Terbaru */}
            <section
              aria-labelledby="recent-activity-heading"
              className="overflow-hidden rounded-2xl border border-[#EAECF0] bg-white md:rounded-xl lg:col-span-8"
            >
              <div className="flex items-center justify-between gap-2 px-4 py-3.5 sm:px-5 sm:py-4">
                <div>
                  <h2
                    id="recent-activity-heading"
                    className="text-[15px] font-semibold text-[#111827]"
                  >
                    Aktivitas Terbaru
                  </h2>
                  <p className="mt-0.5 text-xs text-[#6B7280]">
                    {data.monthlyTransactionCount} transaksi pada {data.monthLabel}
                  </p>
                </div>
                <Link
                  href="/transactions"
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#111827] transition-colors hover:bg-[#F8F9FB]"
                >
                  <span>Lihat Semua</span>
                  <ChevronRight className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
                </Link>
              </div>

              {data.recentTransactions.length === 0 ? (
                <div className="border-t border-[#EAECF0] px-6 py-10 text-center">
                  <p className="text-sm font-semibold text-[#111827]">
                    Belum ada transaksi tercatat
                  </p>
                  <p className="mt-1 text-xs text-[#6B7280]">
                    Mulai catat pemasukan, pengeluaran, atau transfer antar
                    dompet Anda.
                  </p>
                  <button
                    type="button"
                    onClick={() => openTransactionModal()}
                    className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#5E48E8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4C37D6]"
                  >
                    <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    <span>Catat Transaksi Pertama</span>
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-y border-[#EAECF0] bg-[#F9FAFB] text-[12px] font-medium text-[#6B7280]">
                        <th scope="col" className="px-4 py-2.5 font-medium sm:px-5">
                          Transaksi
                        </th>
                        <th
                          scope="col"
                          className="hidden px-4 py-2.5 font-medium sm:table-cell"
                        >
                          Kategori
                        </th>
                        <th
                          scope="col"
                          className="px-4 py-2.5 text-right font-medium sm:px-5"
                        >
                          Nominal
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3F4F6]">
                      {data.recentTransactions.map((tx) => (
                        <tr
                          key={tx.id}
                          onClick={() =>
                            openTransactionModal({ editTransaction: tx })
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              openTransactionModal({ editTransaction: tx });
                            }
                          }}
                          tabIndex={0}
                          className="cursor-pointer transition-colors hover:bg-[#F8F9FB] focus-visible:bg-[#F3F1FF]"
                        >
                          <td className="px-4 py-3 sm:px-5">
                            <div className="flex min-w-0 items-center gap-3">
                              <span
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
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
                                    strokeWidth={1.8}
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <CategoryIcon
                                    name={tx.categoryIcon}
                                    className="h-4 w-4"
                                  />
                                )}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-[13px] font-semibold text-[#111827]">
                                  {tx.title}
                                </p>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#6B7280]">
                                  <span className="truncate">
                                    {tx.type === "transfer"
                                      ? `${tx.walletName} ke ${tx.targetWalletName ?? "Dompet lain"}`
                                      : tx.walletName}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {formatDisplayDateTimeWIB(tx.transactionDate)}
                                  </span>
                                  {tx.items.length > 0 && (
                                    <span className="inline-flex items-center gap-1 rounded bg-[#F3F4F6] px-1.5 py-0.5 font-medium text-[#374151]">
                                      <Layers
                                        className="h-3 w-3"
                                        aria-hidden="true"
                                      />
                                      {tx.items.length} item
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="hidden px-4 py-3 text-[13px] text-[#6B7280] sm:table-cell">
                            {tx.type === "transfer"
                              ? "Transfer"
                              : tx.categoryName ??
                                (tx.items.length > 0
                                  ? "Split Item"
                                  : "Tanpa Kategori")}
                          </td>
                          <td className="px-4 py-3 text-right sm:px-5">
                            <span
                              className={`text-[13px] font-semibold tabular-nums ${
                                tx.type === "income"
                                  ? "text-[#047857]"
                                  : tx.type === "expense"
                                  ? "text-[#C2410C]"
                                  : "text-[#4C37D6]"
                              }`}
                            >
                              {formatSignedRupiah(tx.amount, tx.type)}
                            </span>
                            {tx.type === "transfer" && tx.adminFee > 0 && (
                              <p className="text-[11px] tabular-nums text-[#6B7280]">
                                Admin {formatRupiah(tx.adminFee)}
                              </p>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Kolom Kanan (4/12): Ringkasan & Pengingat Otomatis */}
            <section
              aria-labelledby="insights-heading"
              className="flex flex-col justify-between rounded-2xl border border-[#EAECF0] bg-white p-4 sm:p-5 md:rounded-xl lg:col-span-4"
            >
              <div>
                <div className="mb-4 flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#F3F1FF] text-[#5E48E8]">
                    <Activity className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  </span>
                  <h2
                    id="insights-heading"
                    className="text-[15px] font-semibold text-[#111827]"
                  >
                    Ringkasan &amp; Pengingat
                  </h2>
                </div>

                {data.insights.length === 0 ? (
                  <div className="rounded-xl bg-[#F8F9FB] p-4 text-xs leading-relaxed text-[#6B7280]">
                    <p className="font-semibold text-[#111827]">
                      Semua catatan keuangan terpantau rapi
                    </p>
                    <p className="mt-1">
                      Atur batas anggaran bulanan atau jadwal rutin agar
                      pengingat otomatis muncul di sini.
                    </p>
                    <Link
                      href="/budgets"
                      className="mt-3 inline-flex items-center gap-1 rounded-lg border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#F3F4F6]"
                    >
                      <span>Atur Anggaran</span>
                      <ChevronRight className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
                    </Link>
                  </div>
                ) : (
                  <ol className="space-y-4">
                    {data.insights.map((item, idx) => (
                      <li key={item.id} className="flex items-start gap-3">
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${
                            item.tone === "warning"
                              ? "bg-[#FFF7ED] text-[#C2410C]"
                              : item.tone === "positive"
                              ? "bg-[#ECFDF5] text-[#047857]"
                              : "bg-[#F3F1FF] text-[#5E48E8]"
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] leading-relaxed text-[#374151]">
                            {item.text}
                          </p>
                          <Link
                            href={item.actionHref}
                            className="mt-2 inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#EAECF0] bg-white px-3 py-1 text-xs font-semibold text-[#111827] transition-colors hover:bg-[#F8F9FB]"
                          >
                            <span>{item.actionLabel}</span>
                            <ChevronRight
                              className="h-3.5 w-3.5 text-[#6B7280]"
                              aria-hidden="true"
                            />
                          </Link>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              {/* Quick link to real AI Assistant */}
              <div className="mt-5 flex items-center justify-between border-t border-[#F3F4F6] pt-3.5 text-xs">
                <span className="text-[#6B7280]">Butuh analisis mendalam?</span>
                <Link
                  href="/ai-assistant"
                  className="inline-flex items-center gap-1 font-semibold text-[#5E48E8] hover:text-[#4C37D6] hover:underline"
                >
                  <span>Tanya Asisten AI</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
