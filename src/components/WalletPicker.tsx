"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Banknote,
  Building2,
  Check,
  ChevronDown,
  CreditCard,
  Layers,
  Smartphone,
  Wallet,
  X,
} from "lucide-react";
import { formatRupiah } from "@/lib/format";
import { WalletDTO, WalletType } from "@/lib/types";

const WALLET_TYPE_META: Record<
  WalletType,
  { label: string; bg: string; fg: string; icon: typeof Wallet }
> = {
  cash: {
    label: "Tunai",
    bg: "bg-[#ECFDF5]",
    fg: "text-[#059669]",
    icon: Banknote,
  },
  bank: {
    label: "Bank",
    bg: "bg-[#EFF6FF]",
    fg: "text-[#2563EB]",
    icon: Building2,
  },
  ewallet: {
    label: "e-Wallet",
    bg: "bg-[#F3F1FF]",
    fg: "text-[#5E48E8]",
    icon: Smartphone,
  },
  credit: {
    label: "Kartu Kredit",
    bg: "bg-[#FFFBEB]",
    fg: "text-[#D97706]",
    icon: CreditCard,
  },
};

function getWalletMeta(type: string) {
  return (
    WALLET_TYPE_META[type as WalletType] ?? {
      label: "Dompet",
      bg: "bg-[#F3F4F6]",
      fg: "text-[#4B5563]",
      icon: Wallet,
    }
  );
}

export interface WalletPickerItem {
  id: string;
  name: string;
  type: string;
  balance: number;
  isArchived?: boolean;
}

export interface WalletPickerProps {
  wallets: WalletPickerItem[];
  value: string;
  onChange: (walletId: string) => void;
  title?: string;
  allowAll?: boolean;
  allowNone?: boolean;
  noneLabel?: string;
  noneSubtitle?: string;
  placeholder?: string;
  disabled?: boolean;
  compact?: boolean;
  id?: string;
}

export function WalletPicker({
  wallets,
  value,
  onChange,
  title = "Pilih Dompet",
  allowAll = false,
  allowNone = false,
  noneLabel = "Tanpa dompet spesifik",
  noneSubtitle = "Tidak ditautkan ke saldo dompet mana pun",
  placeholder = "Pilih Dompet",
  disabled = false,
  compact = false,
  id,
}: WalletPickerProps) {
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

  const selectedWallet =
    value === "all" ? null : wallets.find((w) => w.id === value) ?? null;
  const selectedMeta = selectedWallet ? getWalletMeta(selectedWallet.type) : null;
  const SelectedIcon = selectedMeta?.icon ?? Wallet;

  return (
    <>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => !disabled && setOpen(true)}
        className={`flex w-full items-center justify-between gap-2.5 rounded-xl border border-[#D1D5DB] bg-white text-left transition-colors hover:border-[#9CA3AF] focus:border-[#5E48E8] focus:outline-none disabled:cursor-not-allowed disabled:bg-[#F8F9FB] ${
          compact ? "min-h-[42px] px-2.5 py-1.5" : "min-h-[46px] px-3 py-2"
        }`}
      >
        {value === "all" && allowAll ? (
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F3F1FF] text-[#5E48E8]">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="truncate text-xs font-semibold text-[#111827] sm:text-sm">
              Semua Dompet
            </span>
          </div>
        ) : value === "" && allowNone ? (
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`flex shrink-0 items-center justify-center rounded-xl bg-[#F3F4F6] text-[#6B7280] ${
                compact ? "h-7 w-7" : "h-8 w-8"
              }`}
            >
              <Wallet className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="truncate text-xs font-semibold text-[#374151] sm:text-sm">
              {noneLabel}
            </span>
          </div>
        ) : selectedWallet && selectedMeta ? (
          <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`flex shrink-0 items-center justify-center rounded-xl ${selectedMeta.bg} ${selectedMeta.fg} ${
                  compact ? "h-7 w-7" : "h-8 w-8"
                }`}
              >
                <SelectedIcon className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              </span>
              <span className="truncate text-xs font-semibold text-[#111827] sm:text-sm">
                {selectedWallet.name}
              </span>
            </div>
            {!compact && (
              <span
                className={`shrink-0 text-xs font-bold tabular-nums ${
                  selectedWallet.balance < 0 ? "text-[#C2410C]" : "text-[#6B7280]"
                }`}
              >
                {formatRupiah(selectedWallet.balance)}
              </span>
            )}
          </div>
        ) : (
          <span className="truncate text-xs font-medium text-[#6B7280] sm:text-sm">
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
                  aria-label="Tutup pemilih dompet"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[#EAECF0] bg-white text-[#6B7280] hover:text-[#111827]"
                >
                  <X className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                </button>
              </div>

              <div className="max-h-[58dvh] space-y-2 overflow-y-auto pr-0.5">
                {allowNone && (
                  <button
                    type="button"
                    onClick={() => {
                      onChange("");
                      setOpen(false);
                    }}
                    className={`flex min-h-[56px] w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-all ${
                      value === ""
                        ? "border-[#5E48E8] bg-[#F3F1FF] ring-1 ring-[#5E48E8]"
                        : "border-[#EAECF0] bg-white hover:bg-[#F9FAFB]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F3F4F6] text-[#6B7280]">
                        <Wallet className="h-4.5 w-4.5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#111827]">
                          {noneLabel}
                        </p>
                        <p className="truncate text-[11px] text-[#6B7280]">
                          {noneSubtitle}
                        </p>
                      </div>
                    </div>
                    {value === "" && (
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#5E48E8] text-white">
                        <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                      </span>
                    )}
                  </button>
                )}

                {allowAll && (
                  <button
                    type="button"
                    onClick={() => {
                      onChange("all");
                      setOpen(false);
                    }}
                    className={`flex min-h-[56px] w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-all ${
                      value === "all"
                        ? "border-[#5E48E8] bg-[#F3F1FF] ring-1 ring-[#5E48E8]"
                        : "border-[#EAECF0] bg-white hover:bg-[#F9FAFB]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F3F1FF] text-[#5E48E8]">
                        <Layers className="h-4.5 w-4.5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#111827]">
                          Semua Dompet
                        </p>
                        <p className="text-[11px] text-[#6B7280]">
                          Tampilkan transaksi dari semua dompet
                        </p>
                      </div>
                    </div>
                    {value === "all" && (
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#5E48E8] text-white">
                        <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                      </span>
                    )}
                  </button>
                )}

                {wallets.map((w) => {
                  const meta = getWalletMeta(w.type);
                  const Icon = meta.icon;
                  const isSelected = w.id === value;

                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        onChange(w.id);
                        setOpen(false);
                      }}
                      className={`flex min-h-[60px] w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-all ${
                        isSelected
                          ? "border-[#5E48E8] bg-[#F3F1FF] ring-1 ring-[#5E48E8]"
                          : "border-[#EAECF0] bg-white hover:bg-[#F9FAFB]"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.bg} ${meta.fg}`}
                        >
                          <Icon className="h-4.5 w-4.5" strokeWidth={1.9} aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-semibold text-[#111827]">
                              {w.name}
                            </p>
                            {w.isArchived && (
                              <span className="rounded bg-[#F3F4F6] px-1.5 py-0.5 text-[10px] font-medium text-[#6B7280]">
                                Arsip
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#6B7280]">
                            {meta.label}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5">
                        <span
                          className={`text-sm font-bold tabular-nums ${
                            w.balance < 0 ? "text-[#C2410C]" : "text-[#111827]"
                          }`}
                        >
                          {formatRupiah(w.balance)}
                        </span>
                        {isSelected && (
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#5E48E8] text-white">
                            <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                          </span>
                        )}
                      </div>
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
