"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Tag, X } from "lucide-react";
import { CategoryIcon } from "@/lib/category-icons";

export interface OptionPickerItem {
  value: string;
  label: string;
  description?: string;
  dotColor?: string;
  iconName?: string | null;
}

export interface OptionPickerProps {
  options: OptionPickerItem[];
  value: string;
  onChange: (nextValue: string) => void;
  title?: string;
  placeholder?: string;
  disabled?: boolean;
  compact?: boolean;
  id?: string;
  className?: string;
}

export function OptionPicker({
  options,
  value,
  onChange,
  title = "Pilih Opsi",
  placeholder = "Pilih...",
  disabled = false,
  compact = false,
  id,
  className = "",
}: OptionPickerProps) {
  const [open, setOpen] = useState(false);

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

  const selected = options.find((opt) => opt.value === value) ?? null;

  return (
    <>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => !disabled && setOpen(true)}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border border-[#D1D5DB] bg-white text-left transition-colors hover:border-[#9CA3AF] focus:border-[#5E48E8] focus:outline-none disabled:cursor-not-allowed disabled:bg-[#F8F9FB] disabled:text-[#6B7280] ${
          compact
            ? "min-h-[42px] px-3 py-1.5 text-xs"
            : "min-h-[44px] px-3.5 py-2 text-sm"
        } ${className}`}
      >
        {selected ? (
          <span className="flex min-w-0 items-center gap-2">
            {selected.iconName ? (
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg"
                style={{
                  backgroundColor: `${selected.dotColor || "#5E48E8"}1A`,
                  color: selected.dotColor || "#5E48E8",
                }}
              >
                <CategoryIcon name={selected.iconName} className="h-3.5 w-3.5" />
              </span>
            ) : selected.dotColor ? (
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: selected.dotColor }}
              />
            ) : null}
            <span className="truncate font-semibold text-[#111827]">
              {selected.label}
            </span>
          </span>
        ) : (
          <span className="truncate font-medium text-[#6B7280]">
            {placeholder}
          </span>
        )}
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
              aria-label={title}
              className="w-full rounded-t-[28px] border border-[#EAECF0] bg-[#F8F9FC] px-5 pt-3 shadow-2xl sm:max-w-sm sm:rounded-3xl sm:pb-5"
              style={{
                paddingBottom:
                  "calc(1.25rem + env(safe-area-inset-bottom, 0px))",
              }}
            >
              <div
                aria-hidden="true"
                className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-[#D1D5DB] sm:hidden"
              />

              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-base font-bold text-[#111827]">{title}</p>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Tutup pilihan"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[#EAECF0] bg-white text-[#6B7280] hover:text-[#111827]"
                >
                  <X className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                </button>
              </div>

              <div className="max-h-[58dvh] space-y-2 overflow-y-auto pr-0.5">
                {options.map((opt) => {
                  const isSelected = opt.value === value;
                  const accent = opt.dotColor || "#5E48E8";
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        onChange(opt.value);
                        setOpen(false);
                      }}
                      className={`flex min-h-[52px] w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-all ${
                        isSelected
                          ? "border-[#5E48E8] bg-[#F3F1FF] ring-1 ring-[#5E48E8]"
                          : "border-[#EAECF0] bg-white hover:bg-[#F9FAFB]"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {opt.iconName ? (
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                            style={{
                              backgroundColor: `${accent}1A`,
                              color: accent,
                            }}
                          >
                            <CategoryIcon name={opt.iconName} className="h-4 w-4" />
                          </span>
                        ) : opt.dotColor ? (
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                            style={{
                              backgroundColor: `${accent}1A`,
                              color: accent,
                            }}
                          >
                            <Tag className="h-4 w-4" aria-hidden="true" />
                          </span>
                        ) : null}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#111827]">
                            {opt.label}
                          </p>
                          {opt.description && (
                            <p className="truncate text-[11px] text-[#6B7280]">
                              {opt.description}
                            </p>
                          )}
                        </div>
                      </div>

                      {isSelected && (
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#5E48E8] text-white">
                          <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
