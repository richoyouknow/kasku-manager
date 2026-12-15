"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import { formatMonthInputWIB } from "@/lib/date";

const MONTH_SHORT_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

const MONTH_FULL_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

function parseYearMonth(val: string): { year: number; month: number } | null {
  const m = /^(\d{4})-(\d{2})$/.exec((val || "").trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (!Number.isFinite(year) || month < 1 || month > 12) return null;
  return { year, month };
}

function formatMonthDisplayID(val: string): string {
  if (val === "all") return "Semua Bulan";
  const parsed = parseYearMonth(val);
  if (!parsed) return val || "Pilih Bulan";
  return `${MONTH_FULL_ID[parsed.month - 1]} ${parsed.year}`;
}

export interface MonthPickerProps {
  value: string;
  onChange: (nextValue: string) => void;
  variant?: "hero" | "light";
  allowAll?: boolean;
  disabled?: boolean;
  id?: string;
  ariaLabel?: string;
  className?: string;
}

export function MonthPicker({
  value,
  onChange,
  variant = "light",
  allowAll = false,
  disabled = false,
  id,
  ariaLabel = "Pilih periode bulan",
  className = "",
}: MonthPickerProps) {
  const currentWibMonth = formatMonthInputWIB();
  const currentWibParsed = parseYearMonth(currentWibMonth) ?? {
    year: 2026,
    month: 12,
  };
  const selectedParsed = parseYearMonth(value);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState<number>(
    selectedParsed?.year ?? currentWibParsed.year
  );

  function handleOpen() {
    if (disabled) return;
    setViewYear(selectedParsed?.year ?? currentWibParsed.year);
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open]);

  function handleSelectMonth(monthNum: number) {
    const formatted = `${viewYear}-${String(monthNum).padStart(2, "0")}`;
    onChange(formatted);
    setOpen(false);
  }

  const triggerBase =
    variant === "hero"
      ? "inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/25 focus:outline-none focus:ring-2 focus:ring-white/40"
      : "inline-flex min-h-[40px] items-center justify-between gap-2 rounded-xl border border-[#EAECF0] bg-white px-3.5 py-2 text-xs font-semibold text-[#111827] transition-colors hover:border-[#D1D5DB] hover:bg-[#F8F9FC] disabled:cursor-not-allowed disabled:bg-[#F8F9FB] disabled:text-[#9CA3AF]";

  return (
    <>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={handleOpen}
        className={`${triggerBase} ${className}`}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <Calendar
            className={`h-3.5 w-3.5 shrink-0 ${
              variant === "hero" ? "text-white/90" : "text-[#5E48E8]"
            }`}
            strokeWidth={1.9}
            aria-hidden="true"
          />
          <span className="truncate">{formatMonthDisplayID(value)}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 ${
            variant === "hero" ? "text-white/80" : "text-[#6B7280]"
          }`}
          strokeWidth={2}
          aria-hidden="true"
        />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] flex items-end justify-center bg-[#111827]/45 backdrop-blur-[1px] sm:items-center sm:p-4"
            role="presentation"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Pilih bulan dan tahun"
              className="w-full rounded-t-[28px] border border-[#EAECF0] bg-white px-5 pt-3 shadow-2xl sm:max-w-[360px] sm:rounded-3xl sm:pb-5"
              style={{
                paddingBottom:
                  "calc(1.25rem + env(safe-area-inset-bottom, 0px))",
              }}
            >
              <div
                aria-hidden="true"
                className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-[#D1D5DB] sm:hidden"
              />

              {/* Title + Close */}
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm font-bold text-[#111827]">
                  Pilih Periode Bulan
                </p>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Tutup pemilih bulan"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F3F4F6] text-[#6B7280] hover:text-[#111827]"
                >
                  <X className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                </button>
              </div>

              {/* Year Navigator */}
              <div className="mb-3 flex items-center justify-between rounded-2xl border border-[#EAECF0] bg-[#F8F9FC] p-1.5">
                <button
                  type="button"
                  onClick={() => setViewYear((y) => y - 1)}
                  aria-label="Tahun sebelumnya"
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-[#111827] shadow-[0_1px_2px_rgba(16,24,40,0.06)] hover:bg-[#F3F4F6]"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="text-sm font-bold tabular-nums text-[#111827]">
                  {viewYear}
                </span>
                <button
                  type="button"
                  onClick={() => setViewYear((y) => y + 1)}
                  aria-label="Tahun berikutnya"
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-[#111827] shadow-[0_1px_2px_rgba(16,24,40,0.06)] hover:bg-[#F3F4F6]"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* 12 Months Grid */}
              <div className="grid grid-cols-3 gap-2">
                {MONTH_SHORT_ID.map((label, idx) => {
                  const monthNum = idx + 1;
                  const isSelected =
                    selectedParsed?.year === viewYear &&
                    selectedParsed?.month === monthNum;
                  const isCurrentWib =
                    currentWibParsed.year === viewYear &&
                    currentWibParsed.month === monthNum;

                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => handleSelectMonth(monthNum)}
                      aria-pressed={isSelected}
                      className={`min-h-[44px] rounded-xl text-xs font-semibold transition-all ${
                        isSelected
                          ? "bg-gradient-to-br from-[#6D56F5] to-[#5E48E8] text-white shadow-[0_4px_12px_rgba(94,72,232,0.28)]"
                          : isCurrentWib
                          ? "border border-[#5E48E8]/50 bg-[#F3F1FF] text-[#4C37D6]"
                          : "border border-[#EAECF0] bg-white text-[#374151] hover:bg-[#F8F9FC]"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {/* Quick Footer */}
              <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#F3F4F6] pt-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onChange(currentWibMonth);
                      setOpen(false);
                    }}
                    className="min-h-[36px] rounded-xl bg-[#F3F1FF] px-3 py-1.5 text-xs font-semibold text-[#4C37D6] hover:bg-[#EAE6FF]"
                  >
                    Bulan Ini
                  </button>
                  {allowAll && (
                    <button
                      type="button"
                      onClick={() => {
                        onChange("all");
                        setOpen(false);
                      }}
                      className="min-h-[36px] rounded-xl border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#374151] hover:bg-[#F8F9FC]"
                    >
                      Semua Bulan
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-semibold text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
