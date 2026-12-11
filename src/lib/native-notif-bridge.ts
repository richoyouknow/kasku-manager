"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";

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
}

export interface NativeAppVersion {
  versionCode: number;
  versionName: string;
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
