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
import { formatDateInputWIB } from "@/lib/date";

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

const WEEKDAYS_ID = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"] as const;

interface DateParts {
  year: number;
  month: number;
  day: number;
}

function parseYmd(val: string): DateParts | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((val || "").trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!Number.isFinite(year) || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  return { year, month, day };
}

function toYmd(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function formatDateDisplayID(val: string, placeholder: string): string {
  const parsed = parseYmd(val);
  if (!parsed) return placeholder;
  return `${parsed.day} ${MONTH_SHORT_ID[parsed.month - 1]} ${parsed.year}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function firstWeekdayMondayZero(year: number, month: number): number {
  const jsDay = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return (jsDay + 6) % 7;
}

export interface DatePickerProps {
  value: string;
  onChange: (nextDate: string) => void;
  allowClear?: boolean;
  placeholder?: string;
  disabled?: boolean;
  compact?: boolean;
  id?: string;
  className?: string;
}

export function DatePicker({
  value,
  onChange,
  allowClear = false,
  placeholder = "Pilih tanggal",
  disabled = false,
  compact = false,
  id,
  className = "",
}: DatePickerProps) {
  const todayStr = formatDateInputWIB();
  const todayParsed = parseYmd(todayStr) ?? { year: 2026, month: 12, day: 15 };
  const selectedParsed = parseYmd(value);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState<number>(
    selectedParsed?.year ?? todayParsed.year
  );
  const [viewMonth, setViewMonth] = useState<number>(
    selectedParsed?.month ?? todayParsed.month
  );

  function handleOpen() {
    if (disabled) return;
    const base = selectedParsed ?? todayParsed;
    setViewYear(base.year);
    setViewMonth(base.month);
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

  function prevMonth() {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  const totalDays = daysInMonth(viewYear, viewMonth);
  const leadingEmpty = firstWeekdayMondayZero(viewYear, viewMonth);
  const cells: Array<{ day: number | null; ymd: string | null }> = [];
  for (let i = 0; i < leadingEmpty; i += 1) {
    cells.push({ day: null, ymd: null });
  }
  for (let d = 1; d <= totalDays; d += 1) {
    cells.push({ day: d, ymd: toYmd(viewYear, viewMonth, d) });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ day: null, ymd: null });
  }

  return (
    <>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={handleOpen}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border border-[#D1D5DB] bg-white text-left transition-colors hover:border-[#9CA3AF] focus:border-[#5E48E8] focus:outline-none disabled:cursor-not-allowed disabled:bg-[#F8F9FB] disabled:text-[#6B7280] ${
          compact
            ? "min-h-[42px] px-3 py-1.5 text-xs"
            : "min-h-[44px] px-3 py-2 text-sm"
        } ${className}`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Calendar
            className="h-4 w-4 shrink-0 text-[#5E48E8]"
            strokeWidth={1.85}
            aria-hidden="true"
          />
          <span
            className={`truncate font-semibold ${
              selectedParsed ? "text-[#111827]" : "font-medium text-[#6B7280]"
            }`}
          >
            {formatDateDisplayID(value, placeholder)}
          </span>
        </span>
        <ChevronDown
          className="h-4 w-4 shrink-0 text-[#6B7280]"
          strokeWidth={1.9}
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
              aria-label="Pilih tanggal"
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

              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm font-bold text-[#111827]">Pilih Tanggal</p>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Tutup kalender"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F3F4F6] text-[#6B7280] hover:text-[#111827]"
                >
                  <X className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                </button>
              </div>

              {/* Month/Year Header */}
              <div className="mb-3 flex items-center justify-between rounded-2xl border border-[#EAECF0] bg-[#F8F9FC] p-1.5">
                <button
                  type="button"
                  onClick={prevMonth}
                  aria-label="Bulan sebelumnya"
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-[#111827] shadow-[0_1px_2px_rgba(16,24,40,0.06)] hover:bg-[#F3F4F6]"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="text-sm font-bold text-[#111827]">
                  {MONTH_FULL_ID[viewMonth - 1]} {viewYear}
                </span>
                <button
                  type="button"
                  onClick={nextMonth}
                  aria-label="Bulan berikutnya"
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-[#111827] shadow-[0_1px_2px_rgba(16,24,40,0.06)] hover:bg-[#F3F4F6]"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Weekday Labels */}
              <div className="mb-1.5 grid grid-cols-7 text-center">
                {WEEKDAYS_ID.map((dayName) => (
                  <span
                    key={dayName}
                    className="py-1 text-[11px] font-semibold text-[#6B7280]"
                  >
                    {dayName}
                  </span>
                ))}
              </div>

              {/* Days Grid */}
              <div className="grid grid-cols-7 gap-1">
                {cells.map((cell, idx) => {
                  if (!cell.day || !cell.ymd) {
                    return <span key={`empty-${idx}`} className="h-10" />;
                  }
                  const isSelected = value === cell.ymd;
                  const isToday = todayStr === cell.ymd;

                  return (
                    <button
                      key={cell.ymd}
                      type="button"
                      onClick={() => {
                        onChange(cell.ymd!);
                        setOpen(false);
                      }}
                      aria-pressed={isSelected}
                      className={`flex h-10 w-full items-center justify-center rounded-xl text-xs font-semibold tabular-nums transition-all ${
                        isSelected
                          ? "bg-gradient-to-br from-[#6D56F5] to-[#5E48E8] text-white shadow-[0_4px_12px_rgba(94,72,232,0.28)]"
                          : isToday
                          ? "border border-[#5E48E8]/50 bg-[#F3F1FF] text-[#4C37D6]"
                          : "text-[#111827] hover:bg-[#F3F4F6]"
                      }`}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>

              {/* Footer */}
              <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#F3F4F6] pt-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onChange(todayStr);
                      setOpen(false);
                    }}
                    className="min-h-[36px] rounded-xl bg-[#F3F1FF] px-3 py-1.5 text-xs font-semibold text-[#4C37D6] hover:bg-[#EAE6FF]"
                  >
                    Hari Ini
                  </button>
                  {allowClear && value && (
                    <button
                      type="button"
                      onClick={() => {
                        onChange("");
                        setOpen(false);
                      }}
                      className="min-h-[36px] rounded-xl border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#C2410C] hover:bg-[#FFF7ED]"
                    >
                      Hapus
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
