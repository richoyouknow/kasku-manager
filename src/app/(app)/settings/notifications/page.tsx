"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BatteryCharging,
  BellRing,
  CheckCircle2,
  Eye,
  EyeOff,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";
import { useAppActions } from "@/components/AppShell";
import { formatDisplayDateTimeWIB } from "@/lib/date";
import { formatRupiah } from "@/lib/format";
import {
  checkNativeNotifPermission,
  flushNativeWebhookQueue,
  getNativeAppVersion,
  getNativeNotifConfig,
  isAndroidNative,
  NativeAppVersion,
  NativeNotifConfig,
  openNativeBatterySettings,
  openNativeNotifSettings,
  rebindNativeNotifService,
  requestNativePostNotifications,
  saveNativeNotifConfig,
  sendNativeTestWebhook,
  setNativeKeepAlive,
} from "@/lib/native-notif-bridge";

interface WebhookLogItem {
  id: string;
  appName: string | null;
  title: string | null;
  rawText: string;
  status: string;
  parsedInfo: string | null;
  createdAt: string;
}

interface SimulationOutcome {
  status: "parsed" | "ignored" | "duplicate" | "error";
  reason?: string;
  dryRun: boolean;
  parsed?: {
    appLabel: string;
    type?: "income" | "expense";
    amount?: number;
    title?: string;
    matchedWalletName?: string | null;
    walletMatchedByKeyword?: boolean;
    suggestedCategoryName?: string | null;
    idempotencyHash?: string;
  };
  transaction?: { id: string; title: string; amount: number };
}

const PRESET_SAMPLES = [
  {
    label: "BCA Transfer Keluar",
    appName: "BCA",
    packageName: "com.bca",
    title: "m-BCA",
    text: "Transfer ke Budi Santoso sebesar Rp150.000,00 berhasil. Saldo akhir Rp4.850.000,00.",
  },
  {
    label: "Mandiri Livin QRIS",
    appName: "Mandiri",
    packageName: "id.bmri.livin",
    title: "Livin' by Mandiri",
    text: "Pembayaran QRIS di Kopi Kenangan sebesar Rp28.000 berhasil. Sisa saldo Rp2.100.000.",
  },
  {
    label: "SeaBank QRIS Tanpa Rp",
    appName: "SeaBank",
    packageName: "id.co.bankbkemobile.digitalbank",
    title: "Pembayaran QRIS berhasil",
    text: "Pembayaran QRIS untuk Toko Amanah Pojur, SMBR S sebesar 6.000 telah berhasil.",
  },
  {
    label: "SeaBank Dana Masuk",
    appName: "SeaBank",
    packageName: "id.co.bankbkemobile.digitalbank",
    title: "SeaBank",
    text: "Anda menerima transfer sebesar Rp500.000 dari Siti Rahma. Saldo akhir Rp3.500.000.",
  },
  {
    label: "GoPay Pembayaran",
    appName: "GoPay",
    packageName: "com.gojek.gopay",
    title: "GoPay",
    text: "Pembayaran di Warteg Bahari Rp24.000 berhasil. Sisa saldo Rp120.000.",
  },
  {
    label: "BRI BRImo + Saldo Tersedia",
    appName: "BRI",
    packageName: "id.co.bri.brimo",
    title: "BRImo",
    text: "Dana masuk sebesar Rp1.250.000 dari PT Maju Jaya. Saldo tersedia Rp5.600.000.",
  },
  {
    label: "Promo (Diabaikan)",
    appName: "DANA",
    packageName: "id.dana",
    title: "DANA Promo",
    text: "Dapatkan cashback hingga Rp50.000! Klaim voucher sekarang.",
  },
];

const STATUS_BADGE: Record<string, string> = {
  parsed: "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
  ignored: "border-[#EAECF0] bg-[#F8F9FB] text-[#6B7280]",
  duplicate: "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]",
  error: "border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]",
};

export default function NotificationSettingsPage() {
  const { refreshTick, triggerRefresh } = useAppActions();

  // Native Android Bridge state
  const [isNative, setIsNative] = useState(false);
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [endpointUrl, setEndpointUrl] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [hasSavedNativeSecret, setHasSavedNativeSecret] = useState(false);
  const [serviceEnabled, setServiceEnabled] = useState(true);
  const [savingNative, setSavingNative] = useState(false);
  const [syncingNative, setSyncingNative] = useState(false);
  const [rebindingNative, setRebindingNative] = useState(false);
  const [testingNative, setTestingNative] = useState(false);
  const [togglingKeepAlive, setTogglingKeepAlive] = useState(false);
  const [flushingQueue, setFlushingQueue] = useState(false);
  const [nativeVersion, setNativeVersion] = useState<NativeAppVersion | null>(null);
  const [nativeDiag, setNativeDiag] = useState<NativeNotifConfig | null>(null);

  // Simulator state
  const [simAppName, setSimAppName] = useState(PRESET_SAMPLES[0].appName);
  const [simPackage, setSimPackage] = useState(PRESET_SAMPLES[0].packageName);
  const [simTitle, setSimTitle] = useState(PRESET_SAMPLES[0].title);
  const [simText, setSimText] = useState(PRESET_SAMPLES[0].text);
  const [simLoading, setSimLoading] = useState(false);
  const [simResult, setSimResult] = useState<SimulationOutcome | null>(null);

  // Logs state
  const [logs, setLogs] = useState<WebhookLogItem[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({
    parsed: 0,
    ignored: 0,
    duplicate: 0,
    error: 0,
  });
  const [hasServerSecret, setHasServerSecret] = useState(true);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    setError(null);
    try {
      const res = await fetch("/api/webhooks", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Gagal memuat log webhook.");
        return;
      }
      setLogs(json?.logs ?? []);
      setCounts(
        json?.counts ?? { parsed: 0, ignored: 0, duplicate: 0, error: 0 }
      );
      setHasServerSecret(Boolean(json?.hasWebhookSecret));
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  const refreshNativeStatus = useCallback(async () => {
    const native = isAndroidNative();
    setIsNative(native);
    const defaultEndpoint =
      typeof window !== "undefined"
        ? `${window.location.origin}/api/webhook/notif`
        : "";

    if (!native) {
      setEndpointUrl((prev) => prev || defaultEndpoint);
      return;
    }

    try {
      const [cfg, granted, ver] = await Promise.all([
        getNativeNotifConfig(),
        checkNativeNotifPermission(),
        getNativeAppVersion(),
      ]);
      setPermissionGranted(granted);
      setNativeVersion(ver);
      setNativeDiag(cfg);
      if (cfg) {
        setEndpointUrl(cfg.endpointUrl || defaultEndpoint);
        setHasSavedNativeSecret(cfg.hasSecret);
        setServiceEnabled(cfg.enabled);
      }
    } catch {
      setEndpointUrl((prev) => prev || defaultEndpoint);
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs, refreshTick]);

  useEffect(() => {
    refreshNativeStatus();
    function onFocus() {
      refreshNativeStatus();
    }
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshNativeStatus]);

  async function handleSaveNativeConfig(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!endpointUrl.trim()) {
      setError("Endpoint URL webhook wajib diisi.");
      return;
    }

    setSavingNative(true);
    try {
      await saveNativeNotifConfig({
        endpointUrl: endpointUrl.trim(),
        webhookSecret: webhookSecret.trim() || undefined,
        enabled: serviceEnabled,
      });
      setWebhookSecret("");
      await refreshNativeStatus();
      setNotice(
        "Konfigurasi Notification Listener berhasil disimpan ke SharedPreferences Android."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal menyimpan konfigurasi ke perangkat Android."
      );
    } finally {
      setSavingNative(false);
    }
  }

  async function handleSyncFromServer() {
    setError(null);
    setNotice(null);
    setSyncingNative(true);
    try {
      const res = await fetch("/api/webhooks/device-config", {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Gagal mengambil konfigurasi webhook dari server.");
        return;
      }
      if (!json?.configured || !json?.webhookSecret || !json?.endpointUrl) {
        setError(
          "WEBHOOK_SECRET belum dikonfigurasi di environment variables server."
        );
        return;
      }
      await saveNativeNotifConfig({
        endpointUrl: json.endpointUrl,
        webhookSecret: json.webhookSecret,
        enabled: true,
      });
      setWebhookSecret("");
      await refreshNativeStatus();
      setNotice(
        "Endpoint URL & WEBHOOK_SECRET berhasil disinkronkan otomatis ke HP Android."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal menyinkronkan konfigurasi webhook ke Android."
      );
    } finally {
      setSyncingNative(false);
    }
  }

  async function handleRebindListener() {
    setError(null);
    setNotice(null);
    setRebindingNative(true);
    try {
      const res = await rebindNativeNotifService();
      await refreshNativeStatus();
      if (!res) {
        setError("Perintah rebind hanya tersedia di aplikasi APK Android.");
      } else if (!res.granted) {
        setError(
          "Izin Notification Access untuk KasKu masih mati di Pengaturan Android."
        );
      } else {
        setNotice(
          "Permintaan sambung ulang listener Android telah dikirim. Coba tunggu beberapa detik lalu cek status."
        );
      }
    } finally {
      setRebindingNative(false);
    }
  }

  async function handleTestNativeWebhook() {
    setError(null);
    setNotice(null);
    setTestingNative(true);
    try {
      const res = await sendNativeTestWebhook();
      await Promise.all([refreshNativeStatus(), loadLogs()]);
      if (res.ok) {
        setNotice(
          `Tes koneksi langsung dari Android berhasil (${res.detail}). Entri tes tercatat di Webhook Log tanpa mengubah saldo.`
        );
      } else {
        setError(`Tes koneksi dari Android gagal: ${res.detail}`);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal menjalankan tes webhook dari Android."
      );
    } finally {
      setTestingNative(false);
    }
  }

  async function handleToggleKeepAlive() {
    setError(null);
    setNotice(null);
    setTogglingKeepAlive(true);
    try {
      const nextEnabled = !(nativeDiag?.keepAliveEnabled ?? true);
      if (nextEnabled && nativeDiag?.postNotificationsGranted === false) {
        await requestNativePostNotifications();
      }
      const res = await setNativeKeepAlive(nextEnabled);
      await refreshNativeStatus();
      if (!res.supported) {
        setError(
          "Fitur penjaga latar belakang membutuhkan APK KasKu v2.6.0 atau lebih baru."
        );
      } else if (res.enabled) {
        setNotice(
          res.running
            ? "Penjaga latar belakang (Foreground Service) aktif menjaga listener tetap hidup."
            : "Penjaga latar belakang diaktifkan. Pastikan izin Notification Access sudah menyala."
        );
      } else {
        setNotice("Penjaga latar belakang (Foreground Service) dimatikan.");
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal mengubah status penjaga latar belakang."
      );
    } finally {
      setTogglingKeepAlive(false);
    }
  }

  async function handleFlushQueue() {
    setError(null);
    setNotice(null);
    setFlushingQueue(true);
    try {
      const res = await flushNativeWebhookQueue();
      if (!res.supported) {
        setError(
          "Fitur antrean WorkManager membutuhkan APK KasKu v2.6.0 atau lebih baru."
        );
        return;
      }
      if (res.queued === 0) {
        await refreshNativeStatus();
        setNotice("Antrean lokal HP sudah kosong, semua notifikasi sudah terkirim.");
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 1200));
      await Promise.all([refreshNativeStatus(), loadLogs()]);
      setNotice(
        `Pengiriman ulang ${res.queued} notifikasi dari antrean lokal telah dijalankan.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal mengirim ulang antrean webhook dari HP."
      );
    } finally {
      setFlushingQueue(false);
    }
  }

  async function runSimulation(dryRun: boolean) {
    setSimLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/webhooks/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appName: simAppName,
          packageName: simPackage,
          title: simTitle,
          text: simText,
          dryRun,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Simulasi gagal dijalankan.");
        return;
      }
      setSimResult(json);
      if (!dryRun) {
        triggerRefresh();
        await loadLogs();
      }
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setSimLoading(false);
    }
  }

  async function handleClearLogs() {
    const confirmed = window.confirm(
      "Bersihkan seluruh riwayat WebhookLog? Transaksi yang sudah masuk tidak akan terhapus."
    );
    if (!confirmed) return;

    try {
      const res = await fetch("/api/webhooks", { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Gagal membersihkan log.");
        return;
      }
      setNotice(json?.message || "Log webhook berhasil dibersihkan.");
      await loadLogs();
    } catch {
      setError("Gagal terhubung ke server.");
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
            Notifikasi Otomatis &amp; Webhook
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Hubungkan Android Notification Listener, uji parser notifikasi bank
            lewat Simulator, dan pantau Webhook Log.
          </p>
        </div>

        <Link
          href="/inbox"
          className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#5E48E8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#4C37D6]"
        >
          Buka Inbox Review
        </Link>
      </div>

      {!hasServerSecret && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-4 text-sm text-[#C2410C]"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>
            Variabel <code>WEBHOOK_SECRET</code> belum diisi di <code>.env</code>{" "}
            server. Endpoint <code>/api/webhook/notif</code> akan menolak semua
            request hingga secret dikonfigurasi.
          </span>
        </div>
      )}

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
          className="flex items-center gap-2.5 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-4 text-sm text-[#C2410C]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Section 1: Android Native Notification Listener Bridge */}
      <section
        aria-labelledby="android-bridge-heading"
        className="rounded-xl border border-[#EAECF0] bg-white p-5 sm:p-6"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F3F1FF] text-[#5E48E8]">
              <Smartphone className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div>
              <h2
                id="android-bridge-heading"
                className="text-base font-bold text-[#111827]"
              >
                Android Native Notification Listener
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Konfigurasi layanan latar belakang{" "}
                <code>FinanceNotificationService</code> di dalam APK Android
                (menyaring BCA, Mandiri, BRI, BNI, SeaBank, GoPay, OVO, DANA,
                ShopeePay).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isNative && nativeVersion && (
              <span className="inline-flex shrink-0 items-center rounded-md border border-[#EAECF0] bg-[#F8F9FB] px-2.5 py-1 text-xs font-semibold tabular-nums text-[#374151]">
                APK v{nativeVersion.versionName} (build {nativeVersion.versionCode})
              </span>
            )}
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${
                isNative
                  ? permissionGranted
                    ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                    : "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]"
                  : "border-[#EAECF0] bg-[#F8F9FB] text-[#6B7280]"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              {isNative
                ? permissionGranted
                  ? "Izin Notification Access Aktif"
                  : "Izin Notification Access Belum Aktif"
                : "Mode Browser Web"}
            </span>
          </div>
        </div>

        {/* Native Permission & Battery Shortcut Buttons */}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!isNative}
            onClick={() => openNativeNotifSettings()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#5E48E8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4C37D6] disabled:opacity-50"
          >
            <BellRing className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Buka Izin Notification Access Android</span>
          </button>

          <button
            type="button"
            disabled={!isNative}
            onClick={() => openNativeBatterySettings()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-xs font-semibold text-[#111827] hover:bg-[#F8F9FB] disabled:opacity-50"
          >
            <BatteryCharging className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Matikan Pembatasan Baterai</span>
          </button>

          {isNative && (
            <>
              <button
                type="button"
                disabled={syncingNative}
                onClick={handleSyncFromServer}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#D9D4FA] bg-[#F3F1FF] px-3.5 py-2 text-xs font-semibold text-[#4C37D6] hover:bg-[#EAE6FF] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${syncingNative ? "animate-spin" : ""}`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>
                  {syncingNative
                    ? "Menyinkronkan..."
                    : "Sinkronkan Otomatis dari Server"}
                </span>
              </button>

              <button
                type="button"
                disabled={rebindingNative}
                onClick={handleRebindListener}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-xs font-semibold text-[#111827] hover:bg-[#F8F9FB] disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {rebindingNative
                    ? "Menyambung..."
                    : "Sambungkan Ulang Listener"}
                </span>
              </button>

              <button
                type="button"
                disabled={testingNative}
                onClick={handleTestNativeWebhook}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2 text-xs font-semibold text-[#047857] hover:bg-[#D1FAE5] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {testingNative ? "Mengirim..." : "Tes Kirim dari Android"}
                </span>
              </button>

              <button
                type="button"
                disabled={togglingKeepAlive}
                onClick={handleToggleKeepAlive}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-xs font-semibold text-[#111827] hover:bg-[#F8F9FB] disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {togglingKeepAlive
                    ? "Memproses..."
                    : (nativeDiag?.keepAliveEnabled ?? true)
                    ? "Matikan Penjaga Latar Belakang"
                    : "Aktifkan Penjaga Latar Belakang"}
                </span>
              </button>

              <button
                type="button"
                disabled={flushingQueue}
                onClick={handleFlushQueue}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-xs font-semibold text-[#111827] hover:bg-[#F8F9FB] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {flushingQueue
                    ? "Mengirim Ulang..."
                    : `Kirim Ulang Antrean (${nativeDiag?.pendingQueueCount ?? 0})`}
                </span>
              </button>

              <button
                type="button"
                onClick={refreshNativeStatus}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#EAECF0] bg-[#F8F9FB] px-3 py-2 text-xs font-semibold text-[#111827] hover:bg-[#F3F4F6]"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Cek Ulang Status</span>
              </button>
            </>
          )}
        </div>

        {/* Android Live Diagnostics */}
        {isNative && (
          <div className="mt-4 grid grid-cols-1 gap-3 rounded-lg border border-[#EAECF0] bg-[#F8F9FB] p-3.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-[11px] font-medium text-[#6B7280]">
                Status Listener Sistem
              </p>
              <p
                className={`mt-0.5 font-semibold ${
                  nativeDiag?.listenerConnected
                    ? "text-[#047857]"
                    : permissionGranted
                    ? "text-[#B45309]"
                    : "text-[#C2410C]"
                }`}
              >
                {nativeDiag?.listenerConnected
                  ? "Terhubung Aktif"
                  : permissionGranted
                  ? "Izin Aktif (Perlu Rebind / Restart HP)"
                  : "Izin Belum Aktif"}
              </p>
              {nativeDiag?.lastConnectedAt ? (
                <p className="mt-0.5 text-[11px] text-[#6B7280]">
                  Terhubung:{" "}
                  {formatDisplayDateTimeWIB(new Date(nativeDiag.lastConnectedAt))}
                </p>
              ) : null}
            </div>

            <div>
              <p className="text-[11px] font-medium text-[#6B7280]">
                Secret &amp; Endpoint di HP
              </p>
              <p
                className={`mt-0.5 font-semibold ${
                  hasSavedNativeSecret ? "text-[#047857]" : "text-[#C2410C]"
                }`}
              >
                {hasSavedNativeSecret
                  ? "Secret Tersimpan Siap Kirim"
                  : "Secret Kosong (Klik Sinkronkan)"}
              </p>
            </div>

            <div>
              <p className="text-[11px] font-medium text-[#6B7280]">
                Notifikasi Terakhir Terbaca
              </p>
              <p className="mt-0.5 truncate font-medium text-[#111827]">
                {nativeDiag?.lastNotifSummary || "Belum ada notifikasi bank masuk"}
              </p>
            </div>

            <div>
              <p className="text-[11px] font-medium text-[#6B7280]">
                Status Kirim Webhook Terakhir
              </p>
              <p className="mt-0.5 truncate font-medium text-[#111827]">
                {nativeDiag?.lastWebhookStatus || "Belum pernah mengirim"}
              </p>
              {nativeDiag?.lastWebhookTime ? (
                <p className="mt-0.5 text-[11px] text-[#6B7280]">
                  {formatDisplayDateTimeWIB(new Date(nativeDiag.lastWebhookTime))}
                </p>
              ) : null}
            </div>

            <div className="sm:col-span-2">
              <p className="text-[11px] font-medium text-[#6B7280]">
                Penjaga Latar Belakang (Foreground Service)
              </p>
              <p
                className={`mt-0.5 font-semibold ${
                  nativeDiag?.keepAliveRunning
                    ? "text-[#047857]"
                    : nativeDiag?.keepAliveEnabled === false
                    ? "text-[#6B7280]"
                    : "text-[#B45309]"
                }`}
              >
                {nativeDiag?.keepAliveRunning
                  ? "Aktif (Anti-Kill)"
                  : nativeDiag?.keepAliveEnabled === false
                  ? "Nonaktif"
                  : "Siaga (Aktif saat izin menyala)"}
              </p>
              {nativeDiag?.postNotificationsGranted === false && (
                <p className="mt-0.5 text-[11px] text-[#B45309]">
                  Izin notifikasi Android 13+ belum aktif untuk menampilkan ikon penjaga.
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <p className="text-[11px] font-medium text-[#6B7280]">
                Antrean Lokal (WorkManager)
              </p>
              <p className="mt-0.5 font-semibold tabular-nums text-[#111827]">
                {nativeDiag?.pendingQueueCount ?? 0} menunggu kirim
              </p>
            </div>

            {nativeDiag?.recentPackages && nativeDiag.recentPackages.length > 0 && (
              <div className="border-t border-[#EAECF0] pt-2.5 sm:col-span-2 lg:col-span-4">
                <p className="text-[11px] font-medium text-[#6B7280]">
                  Paket Aplikasi Terbaru yang Memicu Notifikasi (untuk cek ID aplikasi bank/e-Wallet)
                </p>
                <p className="mt-0.5 break-all font-mono text-[11px] text-[#111827]">
                  {nativeDiag.recentPackages.join(", ")}
                </p>
              </div>
            )}
          </div>
        )}

        {/* SharedPreferences Config Form */}
        <form
          onSubmit={handleSaveNativeConfig}
          className="mt-5 grid grid-cols-1 gap-4 border-t border-[#F3F4F6] pt-5 md:grid-cols-2"
          noValidate
        >
          <div>
            <label
              htmlFor="native-endpoint"
              className="mb-1.5 block text-sm font-medium text-[#111827]"
            >
              API Endpoint URL (<code>API_ENDPOINT_URL</code>)
            </label>
            <input
              id="native-endpoint"
              type="url"
              value={endpointUrl}
              onChange={(e) => setEndpointUrl(e.target.value)}
              placeholder="https://domain-anda.vercel.app/api/webhook/notif"
              className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm text-[#111827]"
            />
          </div>

          <div>
            <label
              htmlFor="native-secret"
              className="mb-1.5 block text-sm font-medium text-[#111827]"
            >
              Webhook Secret (<code>WEBHOOK_SECRET</code>)
            </label>
            <div className="relative">
              <input
                id="native-secret"
                type={showSecret ? "text" : "password"}
                value={webhookSecret}
                onChange={(e) => setWebhookSecret(e.target.value)}
                placeholder={
                  hasSavedNativeSecret
                    ? "Secret tersimpan (kosongkan jika tidak diubah)"
                    : "Masukkan WEBHOOK_SECRET dari .env server"
                }
                className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 pr-11 text-sm text-[#111827]"
              />
              <button
                type="button"
                onClick={() => setShowSecret((p) => !p)}
                aria-label={showSecret ? "Sembunyikan secret" : "Tampilkan secret"}
                className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                {showSecret ? (
                  <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-2">
            <label className="inline-flex min-h-[44px] items-center gap-2.5 text-sm font-medium text-[#111827]">
              <input
                type="checkbox"
                checked={serviceEnabled}
                onChange={(e) => setServiceEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-[#D1D5DB] accent-[#5E48E8]"
              />
              <span>Aktifkan pengiriman notifikasi otomatis di HP Android</span>
            </label>

            <button
              type="submit"
              disabled={!isNative || savingNative}
              className="min-h-[44px] rounded-lg bg-[#5E48E8] px-5 py-2 text-sm font-semibold text-white hover:bg-[#4C37D6] disabled:opacity-50"
            >
              {savingNative
                ? "Menyimpan..."
                : "Simpan ke SharedPreferences Android"}
            </button>
          </div>
        </form>

        {/* Battery Optimization Instructions */}
        <div className="mt-4 rounded-lg border border-[#F3F4F6] bg-[#F8F9FB] p-4 text-xs leading-relaxed text-[#6B7280]">
          <p className="font-semibold text-[#111827]">
            Panduan Agar Layanan Tidak Dimatikan Sistem Android:
          </p>
          <ol className="mt-1.5 list-decimal space-y-1 pl-4">
            <li>
              Buka tombol <strong>Buka Izin Notification Access</strong> di atas
              lalu aktifkan sakelar untuk aplikasi <strong>KasKu</strong>.
            </li>
            <li>
              Buka <strong>Pengaturan Baterai</strong> dan pilih{" "}
              <strong>Tidak Dibatasi (No Restrictions / Unrestricted)</strong>.
            </li>
            <li>
              Jika tombol sakelar Notification Access redup / diblokir di Android
              13 ke atas karena APK dipasang di luar Play Store, buka{" "}
              <strong>Setelan &rarr; Aplikasi &rarr; KasKu</strong>, ketuk ikon
              titik tiga (&#8942;) di kanan atas, lalu pilih{" "}
              <strong>Izinkan setelan terbatas (Allow restricted settings)</strong>{" "}
              terlebih dahulu.
            </li>
            <li>
              Pada HP Xiaomi (MIUI/HyperOS), Oppo, atau Vivo, aktifkan juga opsi{" "}
              <strong>Autostart / Mulai Otomatis</strong> dan kunci aplikasi di
              Recent Apps agar layanan notifikasi tidak dimatikan sistem.
            </li>
          </ol>
        </div>
      </section>

      {/* Section 2: Webhook Simulator */}
      <section
        aria-labelledby="simulator-heading"
        className="rounded-xl border border-[#EAECF0] bg-white p-5 sm:p-6"
      >
        <div className="mb-4">
          <h2
            id="simulator-heading"
            className="text-base font-bold text-[#111827]"
          >
            Simulator Notifikasi Bank &amp; e-Wallet
          </h2>
          <p className="mt-0.5 text-xs text-[#6B7280]">
            Uji akurasi parsing notifikasi, pencocokan dompet via{" "}
            <code>notifKeywords</code>, dan anti-duplikasi 5 menit tanpa
            transfer uang sungguhan.
          </p>
        </div>

        {/* Preset Chips */}
        <div className="mb-4 flex flex-wrap gap-2">
          {PRESET_SAMPLES.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setSimAppName(preset.appName);
                setSimPackage(preset.packageName);
                setSimTitle(preset.title);
                setSimText(preset.text);
                setSimResult(null);
              }}
              className="min-h-[38px] rounded-lg border border-[#EAECF0] bg-[#F8F9FB] px-3 py-1.5 text-xs font-semibold text-[#111827] hover:border-[#5E48E8] hover:bg-[#F3F1FF] hover:text-[#4C37D6]"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="sim-app"
              className="mb-1.5 block text-sm font-medium text-[#111827]"
            >
              Nama Bank / e-Wallet
            </label>
            <input
              id="sim-app"
              type="text"
              value={simAppName}
              onChange={(e) => setSimAppName(e.target.value)}
              placeholder="Contoh: BCA, Mandiri, GoPay, SeaBank"
              className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm text-[#111827]"
            />
          </div>

          <div>
            <label
              htmlFor="sim-title"
              className="mb-1.5 block text-sm font-medium text-[#111827]"
            >
              Judul Notifikasi
            </label>
            <input
              id="sim-title"
              type="text"
              value={simTitle}
              onChange={(e) => setSimTitle(e.target.value)}
              placeholder="Contoh: m-BCA, GoPay, BRImo"
              className="min-h-[44px] w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm text-[#111827]"
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="sim-text"
              className="mb-1.5 block text-sm font-medium text-[#111827]"
            >
              Isi Teks Notifikasi
            </label>
            <textarea
              id="sim-text"
              rows={3}
              value={simText}
              onChange={(e) => setSimText(e.target.value)}
              placeholder="Tempel contoh teks notifikasi bank/e-Wallet di sini..."
              className="w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm text-[#111827]"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={simLoading}
            onClick={() => runSimulation(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#D9D4FA] bg-[#F3F1FF] px-4 py-2 text-sm font-semibold text-[#4C37D6] hover:bg-[#EAE6FF] disabled:opacity-60"
          >
            <Play className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{simLoading ? "Menguji..." : "Uji Parser (Pratinjau)"}</span>
          </button>

          <button
            type="button"
            disabled={simLoading}
            onClick={() => runSimulation(false)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#5E48E8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#4C37D6] disabled:opacity-60"
          >
            <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Kirim ke Webhook &amp; Inbox</span>
          </button>
        </div>

        {/* Simulation Result Box */}
        {simResult && (
          <div className="mt-4 rounded-xl border border-[#EAECF0] bg-[#F8F9FB] p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase ${
                    STATUS_BADGE[simResult.status] ?? STATUS_BADGE.ignored
                  }`}
                >
                  {simResult.status}
                </span>
                <span className="font-semibold text-[#111827]">
                  {simResult.dryRun
                    ? "Mode Pratinjau (Belum disimpan ke database)"
                    : "Tersimpan ke WebhookLog"}
                </span>
              </div>

              {!simResult.dryRun && simResult.status === "parsed" && (
                <Link
                  href="/inbox"
                  className="font-semibold text-[#047857] underline"
                >
                  Lihat di Inbox Review
                </Link>
              )}
            </div>

            {simResult.reason && (
              <p className="mt-2 text-[#6B7280]">{simResult.reason}</p>
            )}

            {simResult.parsed && simResult.status !== "ignored" && (
              <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="rounded-lg bg-white p-2.5">
                  <dt className="text-[#6B7280]">Nominal &amp; Arah</dt>
                  <dd className="mt-0.5 font-bold tabular-nums text-[#111827]">
                    {simResult.parsed.amount
                      ? formatRupiah(simResult.parsed.amount)
                      : "-"}{" "}
                    ({simResult.parsed.type === "income" ? "Pemasukan" : "Pengeluaran"})
                  </dd>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <dt className="text-[#6B7280]">Judul &amp; Dompet</dt>
                  <dd className="mt-0.5 font-bold text-[#111827]">
                    {simResult.parsed.title} ({simResult.parsed.matchedWalletName ?? "-"})
                  </dd>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <dt className="text-[#6B7280]">Saran Kategori</dt>
                  <dd className="mt-0.5 font-bold text-[#111827]">
                    {simResult.parsed.suggestedCategoryName ?? "Pilih di Inbox"}
                  </dd>
                </div>
              </dl>
            )}
          </div>
        )}
      </section>

      {/* Section 3: Webhook Log Inspector */}
      <section
        aria-labelledby="webhook-log-heading"
        className="rounded-xl border border-[#EAECF0] bg-white p-5 sm:p-6"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2
              id="webhook-log-heading"
              className="text-base font-bold text-[#111827]"
            >
              Webhook Log Inspector (50 Terbaru)
            </h2>
            <div className="mt-1.5 flex flex-wrap gap-2 text-xs font-semibold">
              <span className="rounded bg-[#ECFDF5] px-2 py-0.5 text-[#047857]">
                Parsed: {counts.parsed ?? 0}
              </span>
              <span className="rounded bg-[#F8F9FB] px-2 py-0.5 text-[#6B7280]">
                Ignored: {counts.ignored ?? 0}
              </span>
              <span className="rounded bg-[#FFFBEB] px-2 py-0.5 text-[#B45309]">
                Duplicate: {counts.duplicate ?? 0}
              </span>
              <span className="rounded bg-[#FFF7ED] px-2 py-0.5 text-[#C2410C]">
                Error: {counts.error ?? 0}
              </span>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={loadLogs}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#F8F9FB]"
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Muat Ulang</span>
            </button>
            {logs.length > 0 && (
              <button
                type="button"
                onClick={handleClearLogs}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#FED7AA] bg-white px-3 py-1.5 text-xs font-semibold text-[#C2410C] hover:bg-[#FFF7ED]"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Bersihkan Log</span>
              </button>
            )}
          </div>
        </div>

        {loadingLogs ? (
          <p className="mt-4 py-6 text-center text-sm text-[#6B7280]">
            Memuat riwayat log webhook...
          </p>
        ) : logs.length === 0 ? (
          <div className="mt-4 rounded-lg bg-[#F8F9FB] p-6 text-center text-xs text-[#6B7280]">
            Belum ada log webhook masuk. Coba kirim notifikasi uji lewat
            Simulator di atas.
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-[#F3F4F6]">
            {logs.map((log) => (
              <li key={log.id} className="py-3.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded border px-2 py-0.5 text-[11px] font-bold uppercase ${
                        STATUS_BADGE[log.status] ?? STATUS_BADGE.ignored
                      }`}
                    >
                      {log.status}
                    </span>
                    <span className="text-xs font-bold text-[#111827]">
                      {log.appName ?? "Tidak diketahui"}
                    </span>
                    {log.title && (
                      <span className="text-xs text-[#6B7280]">
                        | {log.title}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-[#6B7280]">
                    {formatDisplayDateTimeWIB(log.createdAt)}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[#111827]">{log.rawText}</p>
                {log.parsedInfo && (
                  <details className="mt-1.5">
                    <summary className="text-[11px] font-semibold text-[#047857]">
                      Detail Hasil Parsing
                    </summary>
                    <pre className="mt-1 overflow-x-auto rounded bg-[#F8F9FB] p-2 text-[11px] text-[#6B7280]">
                      {log.parsedInfo}
                    </pre>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
