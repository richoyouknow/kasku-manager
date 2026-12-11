"use client";

import { FormEvent, Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Eye, EyeOff, Lock } from "lucide-react";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/";

  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (!pin.trim()) {
      setError("Masukkan PIN akses terlebih dahulu.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "PIN akses tidak cocok.");
        return;
      }

      const safeNext =
        nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";
      router.replace(safeNext);
      router.refresh();
    } catch {
      setError("Tidak dapat terhubung ke server. Periksa koneksi Anda.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#F8F9FB] px-4 py-10">
      <div className="w-full max-w-md rounded-xl border border-[#EAECF0] bg-white p-6 sm:p-8">
        <div className="mb-6">
          <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#5E48E8] text-white">
            <Lock className="h-5 w-5" strokeWidth={1.85} aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#111827]">
            Masuk ke KasKu
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#6B7280]">
            Masukkan PIN akses pribadi Anda untuk membuka buku kas. Sesi berlaku
            selama 30 hari di perangkat ini.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="access-pin"
              className="mb-1.5 block text-sm font-medium text-[#111827]"
            >
              PIN Akses
            </label>
            <div className="relative">
              <input
                id="access-pin"
                name="pin"
                type={showPin ? "text" : "password"}
                inputMode="numeric"
                autoComplete="current-password"
                autoFocus
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Masukkan PIN Anda"
                className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-2.5 pr-12 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#5E48E8]"
                aria-invalid={error ? "true" : "false"}
                aria-describedby={error ? "login-error" : undefined}
              />
              <button
                type="button"
                onClick={() => setShowPin((prev) => !prev)}
                className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
                aria-label={showPin ? "Sembunyikan PIN" : "Tampilkan PIN"}
              >
                {showPin ? (
                  <EyeOff
                    className="h-4 w-4"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                ) : (
                  <Eye
                    className="h-4 w-4"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>
          </div>

          {error && (
            <div
              id="login-error"
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#B91C1C]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="min-h-[46px] w-full rounded-lg bg-[#5E48E8] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#4C37D6] active:bg-[#3F2BC2] disabled:opacity-60"
          >
            {submitting ? "Memeriksa PIN..." : "Buka Buku Kas"}
          </button>
        </form>

        <p className="mt-6 border-t border-[#EAECF0] pt-4 text-xs text-[#6B7280]">
          Zona waktu aktif: Asia/Jakarta (WIB). PIN dicocokkan langsung dengan
          konfigurasi server.
        </p>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center bg-[#F8F9FB] px-4">
          <p className="text-sm text-[#6B7280]">Memuat halaman masuk...</p>
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
