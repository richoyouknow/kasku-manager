"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  MessageSquareText,
  Send,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useAppActions } from "@/components/AppShell";
import { formatMonthInputWIB } from "@/lib/date";

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  meta?: string;
}

const STARTER_PROMPTS = [
  "Ringkas arus kas dan pengeluaran terbesar saya bulan ini.",
  "Kategori anggaran mana yang paling dekat atau melewati batas?",
  "Bandingkan pengeluaran bulan ini dengan bulan lalu dan beri saran hemat.",
  "Bagaimana kondisi saldo bebas pakai, target tabungan, dan hutang saya?",
];

export default function AiAssistantPage() {
  const { refreshTick } = useAppActions();

  const [monthKey, setMonthKey] = useState<string>(() => formatMonthInputWIB());
  const [aiStatus, setAiStatus] = useState<{
    loading: boolean;
    masterEnabled: boolean;
    activeCount: number;
    aiAvailable: boolean;
  }>({
    loading: true,
    masterEnabled: false,
    activeCount: 0,
    aiAvailable: false,
  });

  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const loadAiStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/ai/providers?statusOnly=true", {
        cache: "no-store",
      });
      const json = await res.json();
      if (res.ok) {
        setAiStatus({
          loading: false,
          masterEnabled: Boolean(json?.masterEnabled),
          activeCount: Number(json?.activeCount ?? 0),
          aiAvailable: Boolean(json?.aiAvailable),
        });
        return;
      }
    } catch {
      // ignore
    }
    setAiStatus((prev) => ({ ...prev, loading: false }));
  }, []);

  useEffect(() => {
    loadAiStatus();
  }, [loadAiStatus, refreshTick]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  async function sendQuestion(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending || !aiStatus.aiAvailable) return;

    setError(null);
    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: "user",
      content: trimmed,
    };

    const nextHistory = [...messages, userTurn];
    setMessages(nextHistory);
    setInput("");
    setSending(true);

    try {
      const res = await fetch("/api/ai/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task: "chat_analysis",
          message: trimmed,
          month: monthKey,
          history: messages.slice(-6).map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Asisten AI gagal merespons.");
        return;
      }

      const fallbackNote =
        Array.isArray(json?.attempts) && json.attempts.length > 1
          ? ` | Fallback setelah ${json.attempts.length - 1} percobaan gagal`
          : "";
      const meta = json?.usedProvider
        ? `${json.usedProvider.providerName} / ${json.usedProvider.modelId} (${json.latencyMs ?? 0} ms)${fallbackNote}`
        : undefined;

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: json.reply || "(Tidak ada jawaban)",
          meta,
        },
      ]);
    } catch {
      setError("Gagal terhubung ke server untuk analisis AI.");
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    sendQuestion(input);
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
            Asisten Analisis Keuangan
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Tanya jawab seputar pengeluaran, anggaran, hutang, dan tabungan
            berdasarkan data nyata di database Anda.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2">
            <label
              htmlFor="ai-month"
              className="text-xs font-semibold text-[#6B7280]"
            >
              Bulan Konteks
            </label>
            <input
              id="ai-month"
              type="month"
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value || formatMonthInputWIB())}
              className="min-h-[44px] rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
            />
          </div>

          <Link
            href="/settings/ai"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-2 text-xs font-semibold text-[#111827] hover:bg-[#F3F4F6]"
          >
            <SlidersHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Pengaturan AI</span>
          </Link>
        </div>
      </div>

      {/* Loading / Disabled State */}
      {aiStatus.loading ? (
        <div
          role="status"
          className="rounded-xl border border-[#EAECF0] bg-white p-8 text-center text-sm text-[#6B7280]"
        >
          Memeriksa status provider AI...
        </div>
      ) : !aiStatus.aiAvailable ? (
        <section className="rounded-xl border border-[#EAECF0] bg-white p-8 text-center">
          <div className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#F8F9FB] text-[#6B7280]">
            <SlidersHorizontal className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-[#111827]">
            {!aiStatus.masterEnabled
              ? "Fitur AI sedang dinonaktifkan"
              : "Belum ada provider AI aktif"}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#6B7280]">
            {!aiStatus.masterEnabled
              ? "Nyalakan sakelar utama fitur AI di halaman Pengaturan AI untuk mulai berdiskusi tentang laporan keuangan Anda."
              : "Tambahkan minimal satu API key (Gemini, Groq, OpenRouter, atau custom) di halaman Pengaturan AI."}
          </p>
          <div className="mt-4">
            <Link
              href="/settings/ai"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#5E48E8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4C37D6]"
            >
              <SlidersHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Buka Pengaturan AI</span>
            </Link>
          </div>
        </section>
      ) : (
        <section
          aria-label="Ruang percakapan asisten keuangan"
          className="flex flex-col rounded-xl border border-[#EAECF0] bg-white"
        >
          {/* Chat Thread */}
          <div className="min-h-[340px] max-h-[55dvh] space-y-4 overflow-y-auto p-5">
            {messages.length === 0 ? (
              <div className="py-4">
                <div className="mb-3 flex items-center gap-2 text-sm font-bold text-[#111827]">
                  <MessageSquareText
                    className="h-4 w-4 text-[#5E48E8]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>Pilih pertanyaan awal atau ketik pertanyaan Anda:</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => sendQuestion(prompt)}
                      className="min-h-[48px] rounded-xl border border-[#EAECF0] bg-[#F8F9FB] px-4 py-3 text-left text-xs font-medium text-[#111827] transition-colors hover:border-[#5E48E8] hover:bg-[#F3F1FF] hover:text-[#4C37D6]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setMessages([]);
                      setError(null);
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-[#EAECF0] bg-[#F8F9FB] px-2.5 text-xs font-semibold text-[#6B7280] hover:text-[#111827]"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Bersihkan Chat</span>
                  </button>
                </div>

                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${
                      msg.role === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    <div
                      className={`max-w-[88%] rounded-xl px-4 py-3 text-sm leading-relaxed sm:max-w-[78%] ${
                        msg.role === "user"
                          ? "bg-[#5E48E8] text-white"
                          : "border border-[#EAECF0] bg-[#F8F9FB] text-[#111827]"
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                      {msg.meta && (
                        <p className="mt-2 border-t border-[#EAECF0] pt-1.5 text-[11px] text-[#6B7280]">
                          Model: {msg.meta}
                        </p>
                      )}
                    </div>
                  </div>
                ))}

                {sending && (
                  <div className="flex justify-start" role="status">
                    <div className="rounded-xl border border-[#EAECF0] bg-[#F8F9FB] px-4 py-3 text-xs text-[#6B7280]">
                      Menganalisis data keuangan Anda...
                    </div>
                  </div>
                )}
              </>
            )}
            <div ref={endRef} />
          </div>

          {error && (
            <div
              role="alert"
              className="mx-5 mb-3 flex items-start gap-2 rounded-lg border border-[#FED7AA] bg-[#FFF7ED] px-3.5 py-2.5 text-xs text-[#C2410C]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}

          {/* Input Bar */}
          <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-2 border-t border-[#F3F4F6] p-4 sm:flex-row"
            noValidate
          >
            <label htmlFor="ai-chat-input" className="sr-only">
              Tulis pertanyaan analisis keuangan
            </label>
            <input
              id="ai-chat-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
              placeholder="Contoh: Berapa total makan & minum saya bulan ini?"
              className="min-h-[46px] flex-1 rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-2 text-sm text-[#111827] placeholder:text-[#6B7280]"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-[#5E48E8] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#4C37D6] disabled:opacity-50"
            >
              <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{sending ? "Mengirim..." : "Kirim"}</span>
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
