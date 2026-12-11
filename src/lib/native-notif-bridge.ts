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
