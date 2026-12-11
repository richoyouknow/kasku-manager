"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  RefreshCw,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAppActions } from "@/components/AppShell";
import { fetchJsonCached, getCachedApi } from "@/lib/client-cache";
import { formatMonthInputWIB } from "@/lib/date";
import { formatRupiah } from "@/lib/format";
import { ReportsResponseDTO } from "@/lib/types";

function formatAxisRupiah(value: number): string {
  if (value >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(1)}M`;
  }
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1)}jt`;
  }
  if (value >= 1_000) {
    return `${Math.round(value / 1_000)}rb`;
  }
  return String(value);
}

export default function ReportsPage() {
  const { refreshTick } = useAppActions();

  const [monthKey, setMonthKey] = useState<string>(() => formatMonthInputWIB());
  const [data, setData] = useState<ReportsResponseDTO | null>(() =>
    getCachedApi<ReportsResponseDTO>(`/api/reports?month=${encodeURIComponent(formatMonthInputWIB())}`)
  );
  const [loading, setLoading] = useState<boolean>(() => !data);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    const url = `/api/reports?month=${encodeURIComponent(monthKey)}`;
    const cached = getCachedApi<ReportsResponseDTO>(url);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await fetchJsonCached<ReportsResponseDTO & { error?: string }>(url);
      if (!res.ok) {
        setError(res.data?.error || "Gagal memuat laporan analitik.");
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
    loadReports();
  }, [loadReports, refreshTick]);

  const hasSixMonthData =
    data?.sixMonthSeries.some((p) => p.income > 0 || p.expense > 0) ?? false;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
            Laporan Analitik
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Sebaran pengeluaran per kategori dan perbandingan arus kas 6 bulan
            terakhir berdasarkan zona waktu WIB.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="report-month"
            className="text-xs font-semibold text-[#6B7280]"
          >
            Bulan Acuan (WIB)
          </label>
          <input
            id="report-month"
            type="month"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value || formatMonthInputWIB())}
            className="min-h-[44px] rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm font-medium text-[#111827]"
          />
        </div>
      </div>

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
            onClick={loadReports}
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
          Menyusun grafik dan ringkasan laporan...
        </div>
      ) : data ? (
        <>
          {/* Comparison Summary Cards */}
          <section
            aria-label="Perbandingan bulan ini dan bulan lalu"
            className="grid grid-cols-1 gap-4 md:grid-cols-3"
          >
            {/* Pengeluaran + Selisih % vs Bulan Lalu */}
            <div className="rounded-xl border border-[#EAECF0] bg-white p-5">
              <p className="text-xs font-semibold text-[#6B7280]">
                Pengeluaran ({data.monthLabel})
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-[#C2410C]">
                {formatRupiah(data.currentExpense)}
              </p>
              <div className="mt-2 text-xs">
                {data.expenseDiffPercent !== null ? (
                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${
                      data.expenseDiffAmount > 0
                        ? "text-[#C2410C]"
                        : "text-[#047857]"
                    }`}
                  >
                    {data.expenseDiffAmount > 0 ? (
                      <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    ) : (
                      <ArrowDownRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    )}
                    {data.expenseDiffPercent > 0 ? "+" : ""}
                    {data.expenseDiffPercent}% dibanding {data.previousMonthLabel} (
                    {formatRupiah(data.previousExpense)})
                  </span>
                ) : (
                  <span className="text-[#6B7280]">
                    Belum ada pengeluaran pada {data.previousMonthLabel}
                  </span>
                )}
              </div>
            </div>

            {/* Pemasukan + Selisih % vs Bulan Lalu */}
            <div className="rounded-xl border border-[#EAECF0] bg-white p-5">
              <p className="text-xs font-semibold text-[#6B7280]">
                Pemasukan ({data.monthLabel})
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-[#047857]">
                {formatRupiah(data.currentIncome)}
              </p>
              <div className="mt-2 text-xs">
                {data.incomeDiffPercent !== null ? (
                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${
                      data.incomeDiffAmount >= 0
                        ? "text-[#047857]"
                        : "text-[#C2410C]"
                    }`}
                  >
                    {data.incomeDiffAmount >= 0 ? (
                      <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    ) : (
                      <ArrowDownRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    )}
                    {data.incomeDiffPercent > 0 ? "+" : ""}
                    {data.incomeDiffPercent}% dibanding {data.previousMonthLabel} (
                    {formatRupiah(data.previousIncome)})
                  </span>
                ) : (
                  <span className="text-[#6B7280]">
                    Belum ada pemasukan pada {data.previousMonthLabel}
                  </span>
                )}
              </div>
            </div>

            {/* Selisih Bersih */}
            <div className="rounded-xl border border-[#EAECF0] bg-white p-5">
              <p className="text-xs font-semibold text-[#6B7280]">
                Arus Kas Bersih ({data.monthLabel})
              </p>
              <p
                className={`mt-2 text-2xl font-bold tabular-nums ${
                  data.currentNet >= 0 ? "text-[#047857]" : "text-[#C2410C]"
                }`}
              >
                {data.currentNet > 0 ? "+" : ""}
                {formatRupiah(data.currentNet)}
              </p>
              <p className="mt-2 text-xs text-[#6B7280]">
                {data.currentNet >= 0
                  ? "Surplus (pemasukan lebih besar dari pengeluaran)"
                  : "Defisit (pengeluaran melebihi pemasukan bulan ini)"}
              </p>
            </div>
          </section>

          {/* Chart 1: Donut Chart Pengeluaran per Kategori */}
          <section
            aria-labelledby="donut-chart-heading"
            className="rounded-xl border border-[#EAECF0] bg-white p-5 sm:p-6"
          >
            <div className="mb-4">
              <h2
                id="donut-chart-heading"
                className="text-base font-bold text-[#111827]"
              >
                Ke mana pengeluaran Anda pada {data.monthLabel}?
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Distribusi pengeluaran per kategori (termasuk pecahan split item
                dan biaya admin transfer).
              </p>
            </div>

            {data.expenseByCategory.length === 0 ? (
              <div className="rounded-lg bg-[#F8F9FB] p-8 text-center">
                <p className="text-sm font-semibold text-[#111827]">
                  Belum ada pengeluaran pada {data.monthLabel}
                </p>
                <p className="mt-1 text-xs text-[#6B7280]">
                  Grafik kategori akan muncul otomatis setelah Anda mencatat
                  transaksi pengeluaran di bulan ini.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
                <div className="h-72 w-full min-w-0 lg:col-span-5">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.expenseByCategory}
                        dataKey="amount"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={62}
                        outerRadius={104}
                        paddingAngle={2}
                        stroke="#ffffff"
                        strokeWidth={2}
                      >
                        {data.expenseByCategory.map((entry, idx) => (
                          <Cell
                            key={`${entry.name}-${idx}`}
                            fill={entry.color}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value) => formatRupiah(Number(value))}
                        contentStyle={{
                          borderRadius: "8px",
                          borderColor: "#EAECF0",
                          fontSize: "12px",
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="lg:col-span-7">
                  <ul className="divide-y divide-[#F3F4F6]">
                    {data.expenseByCategory.map((slice, idx) => (
                      <li
                        key={`${slice.name}-${idx}`}
                        className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            className="h-3.5 w-3.5 shrink-0 rounded-sm"
                            style={{ backgroundColor: slice.color }}
                          />
                          <span className="truncate text-sm font-medium text-[#111827]">
                            {slice.name}
                          </span>
                        </div>
                        <div className="shrink-0 text-right">
                          <span className="text-sm font-bold tabular-nums text-[#111827]">
                            {formatRupiah(slice.amount)}
                          </span>
                          <span className="ml-2 inline-block w-12 text-right text-xs font-semibold tabular-nums text-[#6B7280]">
                            {slice.percentage}%
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </section>

          {/* Chart 2: Bar Chart Pemasukan vs Pengeluaran 6 Bulan Terakhir */}
          <section
            aria-labelledby="bar-chart-heading"
            className="rounded-xl border border-[#EAECF0] bg-white p-5 sm:p-6"
          >
            <div className="mb-4">
              <h2
                id="bar-chart-heading"
                className="text-base font-bold text-[#111827]"
              >
                Perbandingan Pemasukan dan Pengeluaran (6 Bulan Terakhir)
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Tren arus kas bulanan hingga {data.monthLabel} dalam zona waktu
                WIB.
              </p>
            </div>

            {!hasSixMonthData ? (
              <div className="rounded-lg bg-[#F8F9FB] p-8 text-center">
                <p className="text-sm font-semibold text-[#111827]">
                  Belum ada data transaksi dalam 6 bulan terakhir
                </p>
                <p className="mt-1 text-xs text-[#6B7280]">
                  Catat transaksi pemasukan atau pengeluaran untuk melihat tren
                  perbandingan bulanan di sini.
                </p>
              </div>
            ) : (
              <div className="h-80 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.sixMonthSeries}
                    margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                    <XAxis
                      dataKey="shortLabel"
                      tick={{ fill: "#6B7280", fontSize: 12 }}
                      axisLine={{ stroke: "#EAECF0" }}
                    />
                    <YAxis
                      tickFormatter={formatAxisRupiah}
                      tick={{ fill: "#6B7280", fontSize: 12 }}
                      axisLine={{ stroke: "#EAECF0" }}
                      width={58}
                    />
                    <Tooltip
                      formatter={(value, name) => [
                        formatRupiah(Number(value)),
                        name === "income" ? "Pemasukan" : "Pengeluaran",
                      ]}
                      labelFormatter={(label, payload) =>
                        payload?.[0]?.payload?.fullLabel ?? String(label)
                      }
                      contentStyle={{
                        borderRadius: "8px",
                        borderColor: "#EAECF0",
                        fontSize: "12px",
                      }}
                    />
                    <Legend
                      formatter={(value) =>
                        value === "income" ? "Pemasukan" : "Pengeluaran"
                      }
                      wrapperStyle={{ fontSize: "12px" }}
                    />
                    <Bar
                      dataKey="income"
                      name="income"
                      fill="#10B981"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="expense"
                      name="expense"
                      fill="#F97316"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
