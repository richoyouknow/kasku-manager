"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  Pencil,
  PlugZap,
  Plus,
  Power,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { useAppActions } from "@/components/AppShell";
import { OptionPicker } from "@/components/OptionPicker";
import { formatDisplayDateTimeWIB } from "@/lib/date";
import { SupportedAiProvider } from "@/lib/ai-router";

interface AiProviderDTO {
  id: string;
  providerName: SupportedAiProvider;
  modelId: string;
  apiKeyMasked: string;
  hasApiKey: boolean;
  baseUrl: string | null;
  priorityOrder: number;
  isActive: boolean;
  lastError: string | null;
  lastErrorAt: string | null;
}

const PROVIDER_META: Record<
  SupportedAiProvider,
  {
    label: string;
    defaultModel: string;
    suggestedModels: string[];
    defaultBaseUrl: string;
  }
> = {
  gemini: {
    label: "Google Gemini",
    defaultModel: "gemini-2.5-flash",
    suggestedModels: [
      "gemini-2.5-flash",
      "gemini-2.0-flash",
      "gemini-2.5-pro",
    ],
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
  },
  groq: {
    label: "Groq API",
    defaultModel: "llama-3.3-70b-versatile",
    suggestedModels: [
      "llama-3.3-70b-versatile",
      "llama-3.1-8b-instant",
      "qwen/qwen3-32b",
    ],
    defaultBaseUrl: "https://api.groq.com/openai/v1",
  },
  openrouter: {
    label: "OpenRouter",
    defaultModel: "google/gemini-2.0-flash-001",
    suggestedModels: [
      "google/gemini-2.0-flash-001",
      "meta-llama/llama-3.3-70b-instruct:free",
      "openai/gpt-4o-mini",
    ],
    defaultBaseUrl: "https://openrouter.ai/api/v1",
  },
  custom: {
    label: "OpenAI-Compatible (Custom)",
    defaultModel: "gpt-4o-mini",
    suggestedModels: ["gpt-4o-mini", "deepseek-chat", "llama3.2"],
    defaultBaseUrl: "",
  },
};

export default function AiSettingsPage() {
  const { refreshTick, triggerRefresh } = useAppActions();

  const [masterEnabled, setMasterEnabled] = useState(true);
  const [providers, setProviders] = useState<AiProviderDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Per-provider test results
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<
    Record<string, { ok: boolean; latencyMs?: number; text: string }>
  >({});

  // Add / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AiProviderDTO | null>(null);
  const [providerName, setProviderName] = useState<SupportedAiProvider>("gemini");
  const [modelId, setModelId] = useState(PROVIDER_META.gemini.defaultModel);
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [baseUrl, setBaseUrl] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadProviders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/providers", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Gagal memuat pengaturan AI.");
        return;
      }
      setMasterEnabled(Boolean(json?.masterEnabled));
      setProviders(json?.providers ?? []);
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProviders();
  }, [loadProviders, refreshTick]);

  useEffect(() => {
    if (!modalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setModalOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen]);

  async function handleToggleMaster() {
    setError(null);
    setNotice(null);
    const next = !masterEnabled;
    try {
      const res = await fetch("/api/ai/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ masterEnabled: next }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Gagal mengubah sakelar utama AI.");
        return;
      }
      setMasterEnabled(next);
      setNotice(json?.message || "Status sakelar utama AI diperbarui.");
      triggerRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
    }
  }

  function openCreateModal() {
    setEditing(null);
    setProviderName("gemini");
    setModelId(PROVIDER_META.gemini.defaultModel);
    setApiKey("");
    setShowKey(false);
    setBaseUrl("");
    setIsActive(true);
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(p: AiProviderDTO) {
    setEditing(p);
    setProviderName(p.providerName);
    setModelId(p.modelId);
    setApiKey("");
    setShowKey(false);
    setBaseUrl(p.baseUrl ?? "");
    setIsActive(p.isActive);
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSaveProvider(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);

    if (!modelId.trim()) {
      setFormError("Model ID wajib diisi.");
      return;
    }

    if (!editing && providerName !== "custom" && !apiKey.trim()) {
      setFormError("API Key wajib diisi.");
      return;
    }

    if (providerName === "custom" && !baseUrl.trim()) {
      setFormError(
        "Base URL wajib diisi untuk provider OpenAI-Compatible (Custom)."
      );
      return;
    }

    setSaving(true);
    try {
      const url = editing
        ? `/api/ai/providers/${editing.id}`
        : "/api/ai/providers";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerName,
          modelId: modelId.trim(),
          ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
          baseUrl: baseUrl.trim() || null,
          isActive,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json?.error || "Gagal menyimpan provider AI.");
        return;
      }

      setModalOpen(false);
      setNotice(
        editing
          ? "Konfigurasi provider AI berhasil diperbarui."
          : "Provider AI baru berhasil ditambahkan ke rantai fallback."
      );
      triggerRefresh();
    } catch {
      setFormError("Gagal terhubung ke server.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleProviderActive(p: AiProviderDTO) {
    setError(null);
    try {
      const res = await fetch(`/api/ai/providers/${p.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !p.isActive }),
      });
      if (!res.ok) {
        const json = await res.json();
        setError(json?.error || "Gagal mengubah status provider.");
        return;
      }
      triggerRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
    }
  }

  async function handleMovePriority(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= providers.length) return;

    const reordered = [...providers];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    setProviders(reordered);

    try {
      const res = await fetch("/api/ai/providers/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedIds: reordered.map((p) => p.id) }),
      });
      if (!res.ok) {
        const json = await res.json();
        setError(json?.error || "Gagal mengubah urutan prioritas.");
        await loadProviders();
        return;
      }
      setNotice("Urutan prioritas auto-fallback berhasil diperbarui.");
      triggerRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
      await loadProviders();
    }
  }

  async function handleTestProvider(p: AiProviderDTO) {
    setTestingId(p.id);
    setError(null);
    try {
      const res = await fetch(`/api/ai/providers/${p.id}/test`, {
        method: "POST",
      });
      const json = await res.json();
      if (json?.ok) {
        setTestResults((prev) => ({
          ...prev,
          [p.id]: {
            ok: true,
            latencyMs: json.latencyMs,
            text: `Koneksi berhasil (${json.latencyMs} ms): "${json.reply}"`,
          },
        }));
      } else {
        setTestResults((prev) => ({
          ...prev,
          [p.id]: {
            ok: false,
            latencyMs: json?.latencyMs,
            text: json?.error || "Koneksi gagal.",
          },
        }));
      }
      await loadProviders();
    } catch {
      setTestResults((prev) => ({
        ...prev,
        [p.id]: { ok: false, text: "Kesalahan jaringan saat menguji provider." },
      }));
    } finally {
      setTestingId(null);
    }
  }

  async function handleDeleteProvider(p: AiProviderDTO) {
    const confirmed = window.confirm(
      `Hapus provider ${PROVIDER_META[p.providerName]?.label ?? p.providerName} (${p.modelId})?`
    );
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/ai/providers/${p.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Gagal menghapus provider.");
        return;
      }
      setNotice(json?.message || "Provider dihapus.");
      triggerRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
    }
  }

  const activeProviderCount = providers.filter((p) => p.isActive).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
            Panel Kontrol AI &amp; Fallback
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Kelola API key, model ID, urutan auto-fallback saat HTTP 429 /
            timeout 15 detik, dan sakelar utama seluruh fitur AI.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/ai-assistant"
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-semibold text-[#111827] hover:bg-[#F3F4F6]"
          >
            Buka Asisten AI
          </Link>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#5E48E8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#4C37D6]"
          >
            <Plus className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
            <span>Tambah Provider</span>
          </button>
        </div>
      </div>

      {/* Master On/Off Switch Card */}
      <section
        aria-label="Sakelar utama fitur AI"
        className={`flex flex-col gap-4 rounded-xl border p-5 sm:flex-row sm:items-center sm:justify-between ${
          masterEnabled
            ? "border-[#A7F3D0] bg-[#ECFDF5]"
            : "border-[#EAECF0] bg-white"
        }`}
      >
        <div className="flex items-start gap-3">
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${
              masterEnabled
                ? "bg-[#5E48E8] text-white"
                : "bg-[#F3F4F6] text-[#6B7280]"
            }`}
          >
            <Power className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-bold text-[#111827]">
              Sakelar Utama Fitur AI:{" "}
              {masterEnabled ? "Aktif" : "Nonaktif"}
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              {masterEnabled
                ? activeProviderCount > 0
                  ? `${activeProviderCount} provider aktif siap dipakai di Scan Nota (/scan), Inbox (/inbox), dan Asisten AI (/ai-assistant).`
                  : "Sakelar menyala, tetapi belum ada provider aktif. Tambahkan minimal 1 API key di bawah."
                : "Seluruh tombol AI di Scan Nota, Inbox, dan Asisten AI disembunyikan dan dinonaktifkan sepenuhnya."}
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={masterEnabled}
          onClick={handleToggleMaster}
          className={`min-h-[44px] shrink-0 rounded-lg px-5 py-2 text-sm font-semibold transition-colors ${
            masterEnabled
              ? "bg-[#5E48E8] text-white hover:bg-[#4C37D6]"
              : "border border-[#D1D5DB] bg-[#F8F9FB] text-[#111827] hover:bg-[#F3F4F6]"
          }`}
        >
          {masterEnabled ? "Matikan Semua AI" : "Aktifkan Fitur AI"}
        </button>
      </section>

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
            onClick={loadProviders}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#C2410C] bg-white px-3 py-1.5 text-xs font-semibold text-[#C2410C]"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Muat Ulang</span>
          </button>
        </div>
      )}

      {/* Providers List */}
      <section aria-labelledby="providers-list-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2
            id="providers-list-heading"
            className="text-base font-bold text-[#111827]"
          >
            Urutan Prioritas Auto-Fallback ({providers.length})
          </h2>
          <span className="text-xs text-[#6B7280]">
            Timeout per provider: 15 detik
          </span>
        </div>

        {loading ? (
          <div
            role="status"
            className="rounded-xl border border-[#EAECF0] bg-white p-8 text-center text-sm text-[#6B7280]"
          >
            Memuat daftar provider AI...
          </div>
        ) : providers.length === 0 ? (
          <div className="rounded-xl border border-[#EAECF0] bg-white p-8 text-center">
            <p className="text-sm font-semibold text-[#111827]">
              Belum ada provider AI yang dikonfigurasi
            </p>
            <p className="mt-1 text-xs text-[#6B7280]">
              Tambahkan Gemini, Groq, OpenRouter, atau endpoint OpenAI-compatible
              untuk mengaktifkan fitur AI dengan cadangan otomatis.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#5E48E8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4C37D6]"
            >
              <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              <span>Tambah Provider Pertama</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {providers.map((p, index) => {
              const meta = PROVIDER_META[p.providerName];
              const testFeedback = testResults[p.id];
              return (
                <article
                  key={p.id}
                  className={`rounded-xl border p-5 ${
                    p.isActive
                      ? "border-[#EAECF0] bg-white"
                      : "border-[#EAECF0] bg-[#F8F9FB]"
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-[#5E48E8] px-2 py-0.5 text-xs font-bold tabular-nums text-white">
                          Prioritas #{index + 1}
                        </span>
                        <h3 className="text-base font-bold text-[#111827]">
                          {meta?.label ?? p.providerName}
                        </h3>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                            p.isActive
                              ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                              : "border-[#D1D5DB] bg-white text-[#6B7280]"
                          }`}
                        >
                          {p.isActive ? "Aktif" : "Nonaktif"}
                        </span>
                      </div>

                      <p className="mt-1.5 text-xs text-[#111827]">
                        Model: <code>{p.modelId}</code> | API Key:{" "}
                        <code>{p.apiKeyMasked || "(kosong)"}</code>
                      </p>

                      {p.baseUrl && (
                        <p className="mt-0.5 truncate text-xs text-[#6B7280]">
                          Base URL: <code>{p.baseUrl}</code>
                        </p>
                      )}

                      {p.lastError && (
                        <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-[#FED7AA] bg-[#FFF7ED] px-3 py-2 text-xs text-[#C2410C]">
                          <AlertCircle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <div>
                            <p className="font-semibold">
                              Error terakhir
                              {p.lastErrorAt
                                ? ` (${formatDisplayDateTimeWIB(p.lastErrorAt)})`
                                : ""}
                              :
                            </p>
                            <p className="mt-0.5">{p.lastError}</p>
                          </div>
                        </div>
                      )}

                      {testFeedback && (
                        <div
                          role="status"
                          className={`mt-2.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                            testFeedback.ok
                              ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                              : "border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]"
                          }`}
                        >
                          {testFeedback.text}
                        </div>
                      )}
                    </div>

                    {/* Priority Reorder Controls */}
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => handleMovePriority(index, -1)}
                        aria-label={`Naikkan prioritas ${meta?.label ?? p.providerName}`}
                        className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#EAECF0] bg-white text-[#111827] hover:bg-[#F8F9FB] disabled:opacity-40"
                      >
                        <ArrowUp className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={index === providers.length - 1}
                        onClick={() => handleMovePriority(index, 1)}
                        aria-label={`Turunkan prioritas ${meta?.label ?? p.providerName}`}
                        className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#EAECF0] bg-white text-[#111827] hover:bg-[#F8F9FB] disabled:opacity-40"
                      >
                        <ArrowDown className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Action Row */}
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-[#F3F4F6] pt-4">
                    <button
                      type="button"
                      disabled={testingId === p.id}
                      onClick={() => handleTestProvider(p)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#D9D4FA] bg-[#F3F1FF] px-3.5 py-1.5 text-xs font-semibold text-[#4C37D6] hover:bg-[#EAE6FF] disabled:opacity-60"
                    >
                      <PlugZap className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>
                        {testingId === p.id ? "Menguji..." : "Tes Koneksi"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleProviderActive(p)}
                      className="inline-flex min-h-[42px] items-center rounded-lg border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#F8F9FB]"
                    >
                      {p.isActive ? "Nonaktifkan" : "Aktifkan"}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(p)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#F8F9FB]"
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteProvider(p)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#FED7AA] bg-white px-3 py-1.5 text-xs font-semibold text-[#C2410C] hover:bg-[#FFF7ED]"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal Tambah / Edit Provider */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#111827]/50 sm:items-center sm:p-4"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ai-provider-modal-title"
            className="flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-2xl border border-[#EAECF0] bg-white shadow-xl sm:rounded-xl"
          >
            <div className="flex items-center justify-between border-b border-[#F3F4F6] px-5 py-4">
              <h2
                id="ai-provider-modal-title"
                className="text-lg font-bold text-[#111827]"
              >
                {editing ? "Edit Provider AI" : "Tambah Provider AI"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup dialog"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleSaveProvider}
              className="flex-1 space-y-4 overflow-y-auto p-5"
              noValidate
            >
              <div>
                <label
                  htmlFor="ai-provider-type"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Provider
                </label>
                <OptionPicker
                  id="ai-provider-type"
                  title="Pilih Provider AI"
                  value={providerName}
                  onChange={(val) => {
                    const next = val as SupportedAiProvider;
                    setProviderName(next);
                    if (!editing) {
                      setModelId(PROVIDER_META[next].defaultModel);
                    }
                  }}
                  options={[
                    { value: "gemini", label: "Google Gemini API" },
                    { value: "groq", label: "Groq API" },
                    { value: "openrouter", label: "OpenRouter" },
                    { value: "custom", label: "OpenAI-Compatible (Custom URL)" },
                  ]}
                />
              </div>

              <div>
                <label
                  htmlFor="ai-model-id"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Model ID
                </label>
                <input
                  id="ai-model-id"
                  type="text"
                  value={modelId}
                  onChange={(e) => setModelId(e.target.value)}
                  placeholder={PROVIDER_META[providerName].defaultModel}
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm text-[#111827]"
                />
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {PROVIDER_META[providerName].suggestedModels.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setModelId(m)}
                      className="rounded border border-[#EAECF0] bg-[#F8F9FB] px-2 py-0.5 text-[11px] font-medium text-[#111827] hover:bg-[#ECFDF5]"
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="ai-api-key"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  API Key
                  {editing ? " (Kosongkan jika tidak ingin mengganti)" : ""}
                </label>
                <div className="relative">
                  <input
                    id="ai-api-key"
                    type={showKey ? "text" : "password"}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={
                      editing
                        ? `Tersimpan: ${editing.apiKeyMasked}`
                        : "Masukkan API key provider"
                    }
                    className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 pr-11 text-sm text-[#111827]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((p) => !p)}
                    aria-label={showKey ? "Sembunyikan API key" : "Tampilkan API key"}
                    className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded text-[#6B7280] hover:bg-[#F3F4F6]"
                  >
                    {showKey ? (
                      <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="ai-base-url"
                  className="mb-1.5 block text-sm font-medium text-[#111827]"
                >
                  Base URL{" "}
                  {providerName === "custom" ? "(Wajib)" : "(Opsional)"}
                </label>
                <input
                  id="ai-base-url"
                  type="url"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder={
                    PROVIDER_META[providerName].defaultBaseUrl ||
                    "https://api.example.com/v1"
                  }
                  className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm text-[#111827]"
                />
              </div>

              <label className="flex min-h-[44px] items-center gap-2.5 text-sm text-[#111827]">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-[#D1D5DB] accent-[#5E48E8]"
                />
                <span>Provider aktif di rantai fallback</span>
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
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-semibold text-[#111827] hover:bg-[#F3F4F6]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] rounded-lg bg-[#5E48E8] px-5 py-2 text-sm font-semibold text-white hover:bg-[#4C37D6] disabled:opacity-60"
                >
                  {saving ? "Menyimpan..." : "Simpan Provider"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
