"use client";

import { Capacitor, PluginListenerHandle, registerPlugin } from "@capacitor/core";

export interface NativeNotifConfig {
  endpointUrl: string;
  hasSecret: boolean;
  enabled: boolean;
  allowedPackages: string[];
  listenerConnected?: boolean;
  lastConnectedAt?: number;
  lastNotifSummary?: string;
  lastWebhookStatus?: string;
  lastWebhookTime?: number;
  recentPackages?: string[];
  pendingQueueCount?: number;
  keepAliveEnabled?: boolean;
  keepAliveRunning?: boolean;
  postNotificationsGranted?: boolean;
}

export interface NativeAppVersion {
  versionCode: number;
  versionName: string;
}

export interface ApkDownloadProgress {
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
}

export interface ApkUpdateResult {
  supported: boolean;
  status: "installing" | "permission_required" | "busy" | "fallback";
  message?: string;
  fileSize?: number;
}

export interface NotificationBridgePlugin {
  saveConfig(options: {
    endpointUrl: string;
    webhookSecret?: string;
    enabled?: boolean;
  }): Promise<{ saved: boolean; endpointUrl?: string; hasSecret?: boolean }>;
  getConfig(): Promise<NativeNotifConfig>;
  checkPermission(): Promise<{ granted: boolean; listenerConnected?: boolean }>;
  rebindService(): Promise<{
    granted: boolean;
    requested: boolean;
    listenerConnected?: boolean;
  }>;
  sendTestWebhook(options?: {
    title?: string;
    text?: string;
  }): Promise<{ ok: boolean; detail: string }>;
  openNotificationSettings(): Promise<{ opened: boolean }>;
  openBatterySettings(): Promise<{ opened: boolean }>;
  getAppVersion(): Promise<NativeAppVersion>;
  setKeepAlive(options: { enabled: boolean }): Promise<{
    enabled: boolean;
    running: boolean;
    postNotificationsGranted?: boolean;
  }>;
  flushQueue(): Promise<{ queued: number; triggered: boolean }>;
  requestPostNotifications(): Promise<{ requested: boolean; granted: boolean }>;
  canInstallPackages(): Promise<{ granted: boolean }>;
  downloadAndInstallApk(options: {
    url: string;
  }): Promise<{
    status: "installing" | "permission_required" | "busy";
    message?: string;
    fileSize?: number;
  }>;
  addListener(
    eventName: "apkDownloadProgress",
    listenerFunc: (data: ApkDownloadProgress) => void
  ): Promise<PluginListenerHandle>;
}

const NotificationBridge = registerPlugin<NotificationBridgePlugin>(
  "NotificationBridge"
);

export function isAndroidNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

export async function getNativeNotifConfig(): Promise<NativeNotifConfig | null> {
  if (!isAndroidNative()) return null;
  return NotificationBridge.getConfig();
}

export async function saveNativeNotifConfig(options: {
  endpointUrl: string;
  webhookSecret?: string;
  enabled?: boolean;
}): Promise<{ saved: boolean; endpointUrl?: string; hasSecret?: boolean }> {
  if (!isAndroidNative()) {
    throw new Error("Pengaturan SharedPreferences hanya aktif di aplikasi Android.");
  }
  return NotificationBridge.saveConfig(options);
}

export async function checkNativeNotifPermission(): Promise<boolean> {
  if (!isAndroidNative()) return false;
  const res = await NotificationBridge.checkPermission();
  return Boolean(res?.granted);
}

export async function rebindNativeNotifService(): Promise<{
  granted: boolean;
  requested: boolean;
  listenerConnected?: boolean;
} | null> {
  if (!isAndroidNative()) return null;
  try {
    return await NotificationBridge.rebindService();
  } catch {
    return null;
  }
}

export async function sendNativeTestWebhook(options?: {
  title?: string;
  text?: string;
}): Promise<{ ok: boolean; detail: string }> {
  if (!isAndroidNative()) {
    throw new Error("Tes Android hanya dapat dijalankan dari aplikasi APK.");
  }
  return NotificationBridge.sendTestWebhook(options);
}

export async function openNativeNotifSettings(): Promise<void> {
  if (!isAndroidNative()) return;
  await NotificationBridge.openNotificationSettings();
}

export async function openNativeBatterySettings(): Promise<void> {
  if (!isAndroidNative()) return;
  await NotificationBridge.openBatterySettings();
}

export async function getNativeAppVersion(): Promise<NativeAppVersion | null> {
  if (!isAndroidNative()) return null;
  try {
    return await NotificationBridge.getAppVersion();
  } catch {
    return null;
  }
}

export async function setNativeKeepAlive(enabled: boolean): Promise<{
  supported: boolean;
  enabled: boolean;
  running: boolean;
  postNotificationsGranted?: boolean;
}> {
  if (!isAndroidNative()) {
    return { supported: false, enabled: false, running: false };
  }
  try {
    const res = await NotificationBridge.setKeepAlive({ enabled });
    return {
      supported: true,
      enabled: Boolean(res?.enabled),
      running: Boolean(res?.running),
      postNotificationsGranted: res?.postNotificationsGranted,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      /unimplemented|not implemented|does not exist|no such method/i.test(msg)
    ) {
      return { supported: false, enabled: false, running: false };
    }
    throw err;
  }
}

export async function flushNativeWebhookQueue(): Promise<{
  supported: boolean;
  queued: number;
  triggered: boolean;
}> {
  if (!isAndroidNative()) {
    return { supported: false, queued: 0, triggered: false };
  }
  try {
    const res = await NotificationBridge.flushQueue();
    return {
      supported: true,
      queued: Number(res?.queued ?? 0),
      triggered: Boolean(res?.triggered),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      /unimplemented|not implemented|does not exist|no such method/i.test(msg)
    ) {
      return { supported: false, queued: 0, triggered: false };
    }
    throw err;
  }
}

export async function requestNativePostNotifications(): Promise<{
  supported: boolean;
  requested: boolean;
  granted: boolean;
}> {
  if (!isAndroidNative()) {
    return { supported: false, requested: false, granted: false };
  }
  try {
    const res = await NotificationBridge.requestPostNotifications();
    return {
      supported: true,
      requested: Boolean(res?.requested),
      granted: Boolean(res?.granted),
    };
  } catch {
    return { supported: false, requested: false, granted: false };
  }
}

export async function downloadAndInstallNativeApk(
  url: string,
  onProgress?: (percent: number) => void
): Promise<ApkUpdateResult> {
  if (!isAndroidNative()) {
    return { supported: false, status: "fallback" };
  }

  let handle: PluginListenerHandle | null = null;
  try {
    if (onProgress) {
      handle = await NotificationBridge.addListener(
        "apkDownloadProgress",
        (data) => {
          if (typeof data?.percent === "number") {
            onProgress(data.percent);
          }
        }
      );
    }

    const res = await NotificationBridge.downloadAndInstallApk({ url });
    return {
      supported: true,
      status: res.status,
      message: res.message,
      fileSize: res.fileSize,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      /unimplemented|not implemented|does not exist|no such method/i.test(msg)
    ) {
      return { supported: false, status: "fallback" };
    }
    throw err;
  } finally {
    if (handle) {
      await handle.remove().catch(() => {});
    }
  }
}
