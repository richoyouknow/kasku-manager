"use client";

import {
  createContext,
  FormEvent,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  BellRing,
  ChevronRight,
  DatabaseBackup,
  Download,
  HandCoins,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  PieChart,
  Plus,
  RefreshCw,
  Repeat,
  ScanLine,
  Search,
  SlidersHorizontal,
  Tags,
  Target,
  Wallet,
  X,
} from "lucide-react";
import { formatTodayLabelWIB } from "@/lib/date";
import {
  clearApiCache,
  fetchJsonCached,
  getCachedApi,
} from "@/lib/client-cache";
import {
  downloadAndInstallNativeApk,
  flushNativeWebhookQueue,
  getNativeAppVersion,
  getNativeNotifConfig,
  isAndroidNative,
  saveNativeNotifConfig,
} from "@/lib/native-notif-bridge";
import { TransactionDTO, TransactionType } from "@/lib/types";
import { TransactionFormModal } from "@/components/TransactionFormModal";

interface OpenTransactionOptions {
  editTransaction?: TransactionDTO | null;
  defaultType?: TransactionType;
  defaultWalletId?: string;
}

interface AppActionsContextValue {
  openTransactionModal: (options?: OpenTransactionOptions) => void;
  refreshTick: number;
  triggerRefresh: () => void;
}

const AppActionsContext = createContext<AppActionsContextValue | null>(null);

export function useAppActions(): AppActionsContextValue {
  const ctx = useContext(AppActionsContext);
  if (!ctx) {
    throw new Error("useAppActions harus dipakai di dalam AppShell.");
  }
  return ctx;
}

const MAIN_NAV = [
  { href: "/", label: "Beranda", icon: LayoutDashboard },
  { href: "/wallets", label: "Dompet", icon: Wallet },
  { href: "/transactions", label: "Transaksi", icon: ArrowLeftRight },
  { href: "/inbox", label: "Inbox Review", icon: Inbox },
  { href: "/scan", label: "Scan Nota", icon: ScanLine },
] as const;

const PLANNING_NAV = [
  { href: "/budgets", label: "Anggaran", icon: PieChart },
  { href: "/goals", label: "Target Tabungan", icon: Target },
  { href: "/debts", label: "Hutang & Piutang", icon: HandCoins },
  { href: "/recurring", label: "Transaksi Rutin", icon: Repeat },
  { href: "/categories", label: "Kategori", icon: Tags },
  { href: "/reports", label: "Laporan", icon: BarChart3 },
] as const;

const OTHER_NAV = [
  { href: "/ai-assistant", label: "Asisten AI", icon: MessageSquareText },
  { href: "/settings/notifications", label: "Notifikasi HP", icon: BellRing },
  { href: "/settings/ai", label: "Pengaturan AI", icon: SlidersHorizontal },
  { href: "/settings/backup", label: "Backup & Restore", icon: DatabaseBackup },
] as const;

const ALL_NAV = [...MAIN_NAV, ...PLANNING_NAV, ...OTHER_NAV];

const MOBILE_SHEET_NAV = [
  { href: "/inbox", label: "Inbox Review", icon: Inbox },
  { href: "/scan", label: "Scan Nota", icon: ScanLine },
  { href: "/wallets", label: "Dompet", icon: Wallet },
  { href: "/categories", label: "Kategori", icon: Tags },
  { href: "/budgets", label: "Anggaran", icon: PieChart },
  { href: "/debts", label: "Hutang & Piutang", icon: HandCoins },
  { href: "/recurring", label: "Transaksi Rutin", icon: Repeat },
  { href: "/goals", label: "Target Tabungan", icon: Target },
  { href: "/ai-assistant", label: "Asisten AI", icon: MessageSquareText },
  { href: "/settings/notifications", label: "Notifikasi HP", icon: BellRing },
  { href: "/settings/ai", label: "Pengaturan AI", icon: SlidersHorizontal },
  { href: "/settings/backup", label: "Backup & Restore", icon: DatabaseBackup },
] as const;

function isNavActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function BrandMark() {
  return (
    <span
      aria-hidden="true"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#5E48E8] text-white"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M7.5 6.5V17.5M15.5 6.5L10.5 12L15.5 17.5"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

function getExternalFallbackDownloadUrl(url: string): string {
  if (typeof window === "undefined" || !isAndroidNative()) {
    return url;
  }
  try {
    const parsed = new URL(url, window.location.origin);
    if (
      parsed.origin === window.location.origin &&
      parsed.protocol === "https:"
    ) {
      parsed.protocol = "http:";
      return parsed.toString();
    }
  } catch {
    // Keep original URL on parse failure
  }
  return url;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  const [modalOpen, setModalOpen] = useState(false);
  const [editTx, setEditTx] = useState<TransactionDTO | null>(null);
  const [defaultType, setDefaultType] = useState<TransactionType>("expense");
  const [defaultWalletId, setDefaultWalletId] = useState<string | undefined>(
    undefined
  );
  const [refreshTick, setRefreshTick] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const [inboxCount, setInboxCount] = useState<number>(
    () => getCachedApi<{ count: number }>("/api/inbox?countOnly=true")?.count ?? 0
  );
  const [headerSearch, setHeaderSearch] = useState("");
  const [webUpdateAvailable, setWebUpdateAvailable] = useState(false);
  const [apkUpdate, setApkUpdate] = useState<{
    versionName: string;
    downloadUrl: string;
  } | null>(null);
  const [apkUpdating, setApkUpdating] = useState(false);
  const [apkDownloadPercent, setApkDownloadPercent] = useState(0);
  const [apkUpdateMessage, setApkUpdateMessage] = useState<string | null>(null);
  const [apkFallbackUrl, setApkFallbackUrl] = useState<string | null>(null);
  const [dismissedUpdate, setDismissedUpdate] = useState(false);

  // Mobile Menu Sheet state (Escape closes & returns focus to trigger)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const inboxLoadedOnceRef = useRef(false);

  const todayLabel = useMemo(() => formatTodayLabelWIB(), []);

  useEffect(() => {
    const shouldFetch =
      !inboxLoadedOnceRef.current || refreshTick > 0 || pathname === "/inbox";
    if (!shouldFetch) return;
    inboxLoadedOnceRef.current = true;

    let cancelled = false;
    async function loadInboxCount() {
      try {
        const res = await fetchJsonCached<{ count?: number }>(
          "/api/inbox?countOnly=true"
        );
        if (!res.ok) return;
        if (!cancelled && typeof res.data?.count === "number") {
          setInboxCount(res.data.count);
        }
      } catch {
        // Non-blocking badge refresh
      }
    }
    loadInboxCount();
    return () => {
      cancelled = true;
    };
  }, [refreshTick, pathname]);

  // Check for web or native APK updates on mount & app resume
  useEffect(() => {
    let cancelled = false;
    const currentBuildId = process.env.NEXT_PUBLIC_APP_BUILD_ID || "dev";

    async function checkForUpdates() {
      try {
        const [verRes, nativeVer] = await Promise.all([
          fetch("/api/app-version", { cache: "no-store" }),
          getNativeAppVersion(),
        ]);
        if (!verRes.ok || cancelled) return;
        const json = (await verRes.json()) as {
          webBuildId?: string;
          latestApk?: {
            versionCode?: number | null;
            versionName?: string | null;
            downloadUrl?: string | null;
          } | null;
        };

        const isWebOutdated = Boolean(
          json.webBuildId &&
            currentBuildId !== "dev" &&
            !currentBuildId.startsWith("local-") &&
            json.webBuildId !== "dev" &&
            json.webBuildId !== currentBuildId
        );
        setWebUpdateAvailable(isWebOutdated);

        const isApkOutdated = Boolean(
          nativeVer &&
            json.latestApk?.versionCode &&
            json.latestApk.downloadUrl &&
            json.latestApk.versionCode > nativeVer.versionCode
        );

        if (isApkOutdated && json.latestApk?.downloadUrl) {
          setApkUpdate({
            versionName:
              json.latestApk.versionName || String(json.latestApk.versionCode),
            downloadUrl: json.latestApk.downloadUrl,
          });
        } else {
          setApkUpdate(null);
          setApkFallbackUrl(null);
        }

        if (!isWebOutdated && !isApkOutdated) {
          setDismissedUpdate(false);
        }
      } catch {
        // Silent fallback when offline
      }
    }

    checkForUpdates();
    function onVisibilityChange() {
      if (document.visibilityState === "visible") {
        checkForUpdates();
        if (isAndroidNative()) {
          flushNativeWebhookQueue().catch(() => {});
        }
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  // Auto-sync Android NotificationListener endpoint & secret from authenticated server
  useEffect(() => {
    if (!isAndroidNative()) return;
    let cancelled = false;

    async function syncAndroidWebhookConfig() {
      try {
        const cfg = await getNativeNotifConfig();
        if (cancelled || !cfg) return;

        const currentOrigin =
          typeof window !== "undefined" ? window.location.origin : "";
        const expectedEndpoint = currentOrigin
          ? `${currentOrigin}/api/webhook/notif`
          : "";
        const isLocalEndpoint =
          !cfg.endpointUrl ||
          cfg.endpointUrl.includes("localhost") ||
          cfg.endpointUrl.includes("127.0.0.1") ||
          cfg.endpointUrl.includes("10.0.2.2");

        const needsEndpointUpdate =
          Boolean(expectedEndpoint) &&
          !expectedEndpoint.includes("localhost") &&
          !expectedEndpoint.includes("127.0.0.1") &&
          cfg.endpointUrl !== expectedEndpoint;

        if (!cfg.hasSecret || isLocalEndpoint || needsEndpointUpdate) {
          const res = await fetch("/api/webhooks/device-config", {
            cache: "no-store",
          });
          if (!res.ok || cancelled) return;
          const serverCfg = (await res.json()) as {
            endpointUrl?: string;
            webhookSecret?: string;
            configured?: boolean;
          };
          if (
            serverCfg.configured &&
            serverCfg.webhookSecret &&
            serverCfg.endpointUrl &&
            !cancelled
          ) {
            await saveNativeNotifConfig({
              endpointUrl: serverCfg.endpointUrl,
              webhookSecret: serverCfg.webhookSecret,
              enabled: cfg.enabled ?? true,
            });
          }
        }
        if (!cancelled) {
          await flushNativeWebhookQueue().catch(() => {});
        }
      } catch {
        // Non-blocking native config sync
      }
    }

    syncAndroidWebhookConfig();
    return () => {
      cancelled = true;
    };
  }, []);

  const closeMobileMenu = useCallback(() => {
    setMobileMenuOpen(false);
    setTimeout(() => {
      mobileMenuTriggerRef.current?.focus();
    }, 0);
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        closeMobileMenu();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen, closeMobileMenu]);

  const openTransactionModal = useCallback(
    (options?: OpenTransactionOptions) => {
      setEditTx(options?.editTransaction ?? null);
      setDefaultType(options?.defaultType ?? "expense");
      setDefaultWalletId(options?.defaultWalletId);
      setModalOpen(true);
    },
    []
  );

  const triggerRefresh = useCallback(() => {
    clearApiCache();
    setRefreshTick((n) => n + 1);
  }, []);

  async function handleApkUpdate() {
    if (!apkUpdate || apkUpdating) return;
    setApkUpdating(true);
    setApkDownloadPercent(0);
    setApkUpdateMessage(null);
    setApkFallbackUrl(null);

    try {
      const res = await downloadAndInstallNativeApk(
        apkUpdate.downloadUrl,
        (pct) => setApkDownloadPercent(pct)
      );

      if (!res.supported) {
        const externalUrl = getExternalFallbackDownloadUrl(apkUpdate.downloadUrl);
        setApkFallbackUrl(externalUrl);
        setApkUpdateMessage("Membuka unduhan APK langsung dari server KasKu...");
        window.location.href = externalUrl;
        return;
      }

      if (res.status === "permission_required" || res.status === "busy") {
        setApkUpdateMessage(
          res.message ||
            "Aktifkan izin instalasi untuk KasKu, lalu ketuk Update Sekarang lagi."
        );
        return;
      }

      if (res.status === "installing") {
        setApkDownloadPercent(100);
        setApkUpdateMessage(
          "Unduhan selesai. Konfirmasi pemasangan pada layar Android."
        );
      }
    } catch (err) {
      setApkUpdateMessage(
        err instanceof Error
          ? err.message
          : "Gagal mengunduh pembaruan APK. Silakan coba lagi."
      );
    } finally {
      setApkUpdating(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  function handleHeaderSearchSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = headerSearch.trim();
    if (!trimmed) {
      router.push("/transactions");
      return;
    }
    router.push(`/transactions?q=${encodeURIComponent(trimmed)}`);
  }

  const activeNavItem = useMemo(() => {
    return ALL_NAV.find((item) => isNavActive(pathname, item.href)) ?? ALL_NAV[0];
  }, [pathname]);

  const ActiveHeaderIcon = activeNavItem.icon;

  const isMenuRouteActive = useMemo(
    () => MOBILE_SHEET_NAV.some((item) => isNavActive(pathname, item.href)),
    [pathname]
  );

  const contextValue = useMemo(
    () => ({
      openTransactionModal,
      refreshTick,
      triggerRefresh,
    }),
    [openTransactionModal, refreshTick, triggerRefresh]
  );

  return (
    <AppActionsContext.Provider value={contextValue}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#5E48E8] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Lewati ke konten utama
      </a>

      {/* Desktop Fixed Left Sidebar (>= 768px) */}
      <aside
        aria-label="Navigasi utama desktop"
        className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-[#EAECF0] bg-[#F8F9FA] md:flex xl:w-64"
      >
        {/* Brand Header */}
        <div className="flex h-16 items-center justify-between px-5">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandMark />
            <div className="leading-none">
              <span className="block text-[17px] font-bold tracking-tight text-[#111827]">
                KasKu
              </span>
              <span className="mt-0.5 block text-[11px] font-medium text-[#6B7280]">
                Keuangan Pribadi
              </span>
            </div>
          </Link>
        </div>

        {/* Grouped Navigation */}
        <nav
          className="flex-1 space-y-5 overflow-y-auto px-3.5 py-3"
          aria-label="Menu utama"
        >
          <div>
            <p className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
              Utama
            </p>
            <div className="space-y-0.5">
              {MAIN_NAV.map((item) => (
                <DesktopNavLink
                  key={item.href}
                  href={item.href}
                  label={item.label}
                  icon={item.icon}
                  active={isNavActive(pathname, item.href)}
                  badgeCount={item.href === "/inbox" ? inboxCount : 0}
                />
              ))}
            </div>
          </div>

          <div>
            <p className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
              Perencanaan
            </p>
            <div className="space-y-0.5">
              {PLANNING_NAV.map((item) => (
                <DesktopNavLink
                  key={item.href}
                  href={item.href}
                  label={item.label}
                  icon={item.icon}
                  active={isNavActive(pathname, item.href)}
                />
              ))}
            </div>
          </div>

          <div>
            <p className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
              Lainnya
            </p>
            <div className="space-y-0.5">
              {OTHER_NAV.map((item) => (
                <DesktopNavLink
                  key={item.href}
                  href={item.href}
                  label={item.label}
                  icon={item.icon}
                  active={isNavActive(pathname, item.href)}
                />
              ))}
            </div>
          </div>
        </nav>

        {/* Sidebar Footer */}
        <div className="border-t border-[#EAECF0] p-3.5">
          <p className="mb-2 px-2 text-[11px] font-medium text-[#6B7280]">
            {todayLabel}
          </p>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl border border-[#EAECF0] bg-white px-3 py-2 text-xs font-semibold text-[#111827] transition-colors hover:bg-[#F3F4F6] disabled:opacity-60"
          >
            <LogOut
              className="h-4 w-4 text-[#6B7280]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
          </button>
        </div>
      </aside>

      {/* Right Column: Sticky Top Header Bar + Main Content Area */}
      <div className="min-h-dvh bg-[#F8F9FC] md:pl-60 xl:pl-64">
        {/* Top Header Bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-[#EAECF0]/80 bg-[#F8F9FC]/95 px-4 backdrop-blur-sm sm:px-6 md:h-16 md:border-[#EAECF0] md:bg-white">
          {/* Left: Clean Brand/Title on Mobile | Icon + Title on Desktop */}
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/"
              aria-label="Beranda KasKu"
              className="flex shrink-0 items-center gap-2 md:hidden"
            >
              <BrandMark />
              {pathname === "/" && (
                <span className="text-base font-bold tracking-tight text-[#111827]">
                  KasKu
                </span>
              )}
            </Link>
            <div
              className={`${
                pathname === "/" ? "hidden md:flex" : "flex"
              } min-w-0 items-center gap-2`}
            >
              <ActiveHeaderIcon
                className="hidden h-4 w-4 shrink-0 text-[#6B7280] md:block"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span className="truncate text-[15px] font-bold text-[#111827] md:font-semibold">
                {activeNavItem.label}
              </span>
            </div>
          </div>

          {/* Right: Pill Search + Utility Actions */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <form
              onSubmit={handleHeaderSearchSubmit}
              role="search"
              className="relative hidden sm:block"
            >
              <label htmlFor="global-tx-search" className="sr-only">
                Cari transaksi
              </label>
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <input
                id="global-tx-search"
                type="search"
                value={headerSearch}
                onChange={(e) => setHeaderSearch(e.target.value)}
                placeholder="Cari transaksi..."
                className="h-9 w-48 rounded-full border border-[#EAECF0] bg-[#F8F9FB] pl-9 pr-3.5 text-xs font-medium text-[#111827] placeholder:text-[#6B7280] transition-colors focus:border-[#5E48E8] focus:bg-white lg:w-64"
              />
            </form>

            <button
              type="button"
              onClick={() => openTransactionModal()}
              className="hidden h-9 items-center gap-1.5 rounded-lg bg-[#5E48E8] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#4C37D6] active:bg-[#3F2BC2] md:inline-flex"
            >
              <Plus className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
              <span>Catat</span>
            </button>

            <Link
              href="/inbox"
              aria-label={
                inboxCount > 0
                  ? `Inbox Review (${inboxCount} menunggu konfirmasi)`
                  : "Inbox Review"
              }
              className="relative flex h-9 w-9 items-center justify-center rounded-full border border-[#EAECF0] bg-white text-[#6B7280] transition-colors hover:bg-[#F8F9FB] hover:text-[#111827]"
            >
              <Bell className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
              {inboxCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#F97316] px-1 text-[10px] font-bold tabular-nums text-white">
                  {inboxCount > 99 ? "99+" : inboxCount}
                </span>
              )}
            </Link>

            <Link
              href="/settings/ai"
              aria-label="Pengaturan AI"
              className="hidden h-9 w-9 items-center justify-center rounded-full border border-[#EAECF0] bg-white text-[#6B7280] transition-colors hover:bg-[#F8F9FB] hover:text-[#111827] sm:flex"
            >
              <SlidersHorizontal
                className="h-4 w-4"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              aria-label="Keluar dari akun"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#EAECF0] bg-white text-[#6B7280] transition-colors hover:bg-[#F8F9FB] hover:text-[#111827] md:hidden"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Main Content Canvas */}
        <main id="main-content" className="pb-28 md:pb-10">
          <div className="mx-auto w-full max-w-[1360px] px-4 py-5 sm:px-6 md:py-6">
            {!dismissedUpdate && (apkUpdate || webUpdateAvailable) && (
              <div
                role="status"
                className="mb-4 rounded-xl border border-[#D9D4FA] bg-[#F3F1FF] px-4 py-2.5 text-xs text-[#4C37D6]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {apkUpdate
                        ? `Versi baru APK KasKu v${apkUpdate.versionName} sudah tersedia.`
                        : "Pembaruan tampilan KasKu tersedia. Muat ulang agar versi terbaru tampil."}
                    </p>
                    {apkUpdateMessage && (
                      <p className="mt-0.5 text-[11px] font-medium text-[#5B47D6]">
                        {apkUpdateMessage}
                        {apkFallbackUrl && (
                          <a
                            href={apkFallbackUrl}
                            className="ml-1 font-semibold underline"
                          >
                            Ketuk di sini jika belum mulai
                          </a>
                        )}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {apkUpdate ? (
                      <button
                        type="button"
                        disabled={apkUpdating}
                        onClick={handleApkUpdate}
                        className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-[#5E48E8] px-3 py-1 text-xs font-semibold text-white hover:bg-[#4C37D6] disabled:opacity-60"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {apkUpdating
                            ? apkDownloadPercent > 0
                              ? `Mengunduh ${apkDownloadPercent}%...`
                              : "Mengunduh..."
                            : "Update Sekarang"}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-[#5E48E8] px-3 py-1 text-xs font-semibold text-white hover:bg-[#4C37D6]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Muat Ulang</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDismissedUpdate(true)}
                      aria-label="Tutup info pembaruan"
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[#4C37D6] hover:bg-[#EAE6FF]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                {apkUpdating && apkDownloadPercent > 0 && (
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#DDD6FE]">
                    <div
                      className="h-full rounded-full bg-[#5E48E8] transition-all duration-150"
                      style={{ width: `${apkDownloadPercent}%` }}
                    />
                  </div>
                )}
              </div>
            )}
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (< 768px) - 4 Tabs + Center Floating + FAB */}
      <nav
        aria-label="Navigasi bawah mobile"
        className="fixed inset-x-0 bottom-0 z-30 rounded-t-[24px] border-t border-[#EAECF0]/90 bg-white/95 backdrop-blur-md shadow-[0_-6px_24px_rgba(17,24,39,0.06)] md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 items-end px-2 pb-2 pt-1.5">
          <MobileNavLink
            href="/"
            label="Beranda"
            active={pathname === "/"}
            icon={LayoutDashboard}
          />
          <MobileNavLink
            href="/transactions"
            label="Transaksi"
            active={isNavActive(pathname, "/transactions")}
            icon={ArrowLeftRight}
          />
          <div className="flex flex-col items-center justify-end pb-1">
            <button
              type="button"
              onClick={() => openTransactionModal()}
              aria-label="Catat transaksi baru"
              className="-mt-7 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#7B61FF] via-[#634BF2] to-[#4F39D6] text-white shadow-[0_8px_20px_rgba(94,72,232,0.38)] ring-4 ring-white transition-transform active:scale-95"
            >
              <Plus className="h-6 w-6" strokeWidth={2.4} aria-hidden="true" />
            </button>
          </div>
          <MobileNavLink
            href="/reports"
            label="Laporan"
            active={isNavActive(pathname, "/reports")}
            icon={BarChart3}
          />
          <button
            ref={mobileMenuTriggerRef}
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-menu-sheet"
            className={`relative flex min-h-[48px] flex-col items-center justify-center rounded-xl px-1 py-1 text-[11px] transition-colors ${
              isMenuRouteActive || mobileMenuOpen
                ? "font-semibold text-[#5E48E8]"
                : "font-medium text-[#6B7280] hover:text-[#111827]"
            }`}
          >
            <Menu
              className="h-5 w-5"
              strokeWidth={isMenuRouteActive || mobileMenuOpen ? 2.2 : 1.75}
              aria-hidden="true"
            />
            {inboxCount > 0 && (
              <span
                aria-label={`${inboxCount} notifikasi perlu review`}
                className="absolute right-2.5 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#F97316] px-1 text-[10px] font-bold text-white"
              >
                {inboxCount > 99 ? "99+" : inboxCount}
              </span>
            )}
            <span className="mt-1 leading-none">Menu</span>
          </button>
        </div>
      </nav>

      {/* Mobile Secondary Destinations Sheet ("Menu Keuangan") */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end bg-[#111827]/45 backdrop-blur-[1px] md:hidden"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeMobileMenu();
          }}
        >
          <div
            id="mobile-menu-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-menu-title"
            className="max-h-[86dvh] w-full overflow-y-auto rounded-t-[28px] border-t border-[#EAECF0] bg-[#F8F9FC] px-5 pt-3"
            style={{
              paddingBottom:
                "calc(1.25rem + env(safe-area-inset-bottom, 0px))",
            }}
          >
            {/* Drag Handle Bar */}
            <div
              aria-hidden="true"
              className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-[#D1D5DB]"
            />

            {/* Header */}
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2
                  id="mobile-menu-title"
                  className="text-lg font-bold tracking-tight text-[#111827]"
                >
                  Menu Keuangan
                </h2>
                <p className="text-xs text-[#6B7280]">{todayLabel}</p>
              </div>
              <button
                type="button"
                onClick={closeMobileMenu}
                aria-label="Tutup menu"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#EAECF0] bg-white text-[#6B7280] hover:text-[#111827]"
              >
                <X className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-5">
              {/* Bagian 1: Aksi Cepat */}
              <div>
                <p className="mb-2 px-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                  Aksi Cepat
                </p>
                <div className="grid grid-cols-3 gap-2.5">
                  <Link
                    href="/scan"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-current={isNavActive(pathname, "/scan") ? "page" : undefined}
                    className={`flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-2xl border p-3 text-center transition-colors ${
                      isNavActive(pathname, "/scan")
                        ? "border-[#5E48E8] bg-[#F3F1FF] text-[#4C37D6]"
                        : "border-[#E0DCFF] bg-white text-[#111827] shadow-[0_2px_8px_rgba(94,72,232,0.06)] active:bg-[#F3F1FF]"
                    }`}
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#F3F1FF] text-[#5E48E8]">
                      <ScanLine className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
                    </span>
                    <span className="text-xs font-semibold leading-tight">
                      Scan Nota
                    </span>
                  </Link>

                  <Link
                    href="/ai-assistant"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-current={
                      isNavActive(pathname, "/ai-assistant") ? "page" : undefined
                    }
                    className={`flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-2xl border p-3 text-center transition-colors ${
                      isNavActive(pathname, "/ai-assistant")
                        ? "border-[#10B981] bg-[#ECFDF5] text-[#047857]"
                        : "border-[#D1FAE5] bg-white text-[#111827] shadow-[0_2px_8px_rgba(16,185,129,0.06)] active:bg-[#ECFDF5]"
                    }`}
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#059669]">
                      <MessageSquareText
                        className="h-5 w-5"
                        strokeWidth={1.9}
                        aria-hidden="true"
                      />
                    </span>
                    <span className="text-xs font-semibold leading-tight">
                      Asisten AI
                    </span>
                  </Link>

                  <Link
                    href="/inbox"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-current={isNavActive(pathname, "/inbox") ? "page" : undefined}
                    className={`relative flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-2xl border p-3 text-center transition-colors ${
                      isNavActive(pathname, "/inbox")
                        ? "border-[#F97316] bg-[#FFF7ED] text-[#C2410C]"
                        : "border-[#FFEDD5] bg-white text-[#111827] shadow-[0_2px_8px_rgba(249,115,22,0.06)] active:bg-[#FFF7ED]"
                    }`}
                  >
                    {inboxCount > 0 && (
                      <span className="absolute right-2 top-2 rounded-full bg-[#F97316] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                        {inboxCount > 99 ? "99+" : inboxCount}
                      </span>
                    )}
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FFF7ED] text-[#EA580C]">
                      <Inbox className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
                    </span>
                    <span className="text-xs font-semibold leading-tight">
                      Inbox Review
                    </span>
                  </Link>
                </div>
              </div>

              {/* Bagian 2: Kelola Keuangan */}
              <div>
                <p className="mb-2 px-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                  Kelola Keuangan
                </p>
                <div className="grid grid-cols-3 gap-2.5">
                  {(
                    [
                      {
                        href: "/wallets",
                        label: "Dompet",
                        icon: Wallet,
                        bg: "bg-[#EFF6FF]",
                        fg: "text-[#2563EB]",
                      },
                      {
                        href: "/budgets",
                        label: "Anggaran",
                        icon: PieChart,
                        bg: "bg-[#F3F1FF]",
                        fg: "text-[#5E48E8]",
                      },
                      {
                        href: "/goals",
                        label: "Tabungan",
                        icon: Target,
                        bg: "bg-[#ECFDF5]",
                        fg: "text-[#059669]",
                      },
                      {
                        href: "/debts",
                        label: "Hutang",
                        icon: HandCoins,
                        bg: "bg-[#FFF1F2]",
                        fg: "text-[#E11D48]",
                      },
                      {
                        href: "/recurring",
                        label: "Rutin",
                        icon: Repeat,
                        bg: "bg-[#FFFBEB]",
                        fg: "text-[#D97706]",
                      },
                      {
                        href: "/categories",
                        label: "Kategori",
                        icon: Tags,
                        bg: "bg-[#ECFEFF]",
                        fg: "text-[#0891B2]",
                      },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = isNavActive(pathname, item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        aria-current={active ? "page" : undefined}
                        className={`flex min-h-[82px] flex-col items-center justify-center gap-2 rounded-2xl border p-2.5 text-center transition-colors ${
                          active
                            ? "border-[#5E48E8] bg-[#F3F1FF] text-[#4C37D6]"
                            : "border-[#EAECF0] bg-white text-[#111827] active:bg-[#F3F4F6]"
                        }`}
                      >
                        <span
                          className={`flex h-9 w-9 items-center justify-center rounded-xl ${item.bg} ${item.fg}`}
                        >
                          <Icon className="h-4.5 w-4.5" strokeWidth={1.9} aria-hidden="true" />
                        </span>
                        <span className="truncate text-[11px] font-semibold">
                          {item.label}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Bagian 3: Pengaturan & Sistem */}
              <div>
                <p className="mb-2 px-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                  Pengaturan &amp; Sistem
                </p>
                <div className="divide-y divide-[#F3F4F6] overflow-hidden rounded-2xl border border-[#EAECF0] bg-white">
                  {(
                    [
                      {
                        href: "/settings/notifications",
                        label: "Notifikasi HP",
                        desc: "Listener bank otomatis & webhook log",
                        icon: BellRing,
                        bg: "bg-[#EFF6FF]",
                        fg: "text-[#2563EB]",
                      },
                      {
                        href: "/settings/ai",
                        label: "Pengaturan AI",
                        desc: "Provider API key & model cadangan",
                        icon: SlidersHorizontal,
                        bg: "bg-[#F3F1FF]",
                        fg: "text-[#5E48E8]",
                      },
                      {
                        href: "/settings/backup",
                        label: "Backup & Restore",
                        desc: "Ekspor dan pulihkan data JSON",
                        icon: DatabaseBackup,
                        bg: "bg-[#F3F4F6]",
                        fg: "text-[#374151]",
                      },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = isNavActive(pathname, item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        aria-current={active ? "page" : undefined}
                        className={`flex min-h-[56px] items-center gap-3 px-3.5 py-2.5 transition-colors ${
                          active ? "bg-[#F3F1FF]" : "active:bg-[#F8F9FC]"
                        }`}
                      >
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${item.bg} ${item.fg}`}
                        >
                          <Icon className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-[#111827]">
                            {item.label}
                          </p>
                          <p className="truncate text-[11px] text-[#6B7280]">
                            {item.desc}
                          </p>
                        </div>
                        <ChevronRight
                          className="h-4 w-4 shrink-0 text-[#9CA3AF]"
                          aria-hidden="true"
                        />
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Global Quick/Edit Transaction Modal */}
      <TransactionFormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={triggerRefresh}
        editTransaction={editTx}
        defaultType={defaultType}
        defaultWalletId={defaultWalletId}
      />
    </AppActionsContext.Provider>
  );
}

function DesktopNavLink({
  href,
  label,
  icon: Icon,
  active,
  badgeCount = 0,
}: {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  active: boolean;
  badgeCount?: number;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-[38px] items-center gap-2.5 rounded-xl border px-3 py-2 text-[13px] transition-colors ${
        active
          ? "border-[#E5E7EB] bg-white font-semibold text-[#111827] shadow-[0_1px_2px_rgba(16,24,40,0.04)]"
          : "border-transparent font-medium text-[#6B7280] hover:bg-white/70 hover:text-[#111827]"
      }`}
    >
      <Icon
        className={`h-4 w-4 shrink-0 ${
          active ? "text-[#5E48E8]" : "text-[#6B7280]"
        }`}
        strokeWidth={active ? 2 : 1.75}
        aria-hidden="true"
      />
      <span className="flex-1 truncate">{label}</span>
      {badgeCount > 0 && (
        <span
          aria-label={`${badgeCount} menunggu konfirmasi`}
          className="rounded-full bg-[#F97316] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white"
        >
          {badgeCount > 99 ? "99+" : badgeCount}
        </span>
      )}
    </Link>
  );
}

function MobileNavLink({
  href,
  label,
  active,
  icon: Icon,
}: {
  href: string;
  label: string;
  active: boolean;
  icon: typeof LayoutDashboard;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`relative flex min-h-[48px] flex-col items-center justify-center rounded-xl px-1 py-1 text-[11px] transition-colors ${
        active
          ? "font-semibold text-[#5E48E8]"
          : "font-medium text-[#6B7280] hover:text-[#111827]"
      }`}
    >
      <Icon
        className="h-5 w-5"
        strokeWidth={active ? 2.2 : 1.75}
        aria-hidden="true"
      />
      <span className="mt-1 leading-none">{label}</span>
    </Link>
  );
}
