import fs from "node:fs";
import path from "node:path";
import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Muat nilai CAPACITOR_SERVER_URL dari file .env lokal jika belum tersedia di process.env,
 * sehingga perintah `npm run cap:sync` otomatis membaca URL produksi Vercel atau IP lokal.
 */
function loadServerUrlFromEnv(): string | undefined {
  if (process.env.CAPACITOR_SERVER_URL?.trim()) {
    return process.env.CAPACITOR_SERVER_URL.trim();
  }

  for (const envFile of [".env.local", ".env"]) {
    const fullPath = path.resolve(process.cwd(), envFile);
    if (!fs.existsSync(fullPath)) continue;

    const lines = fs.readFileSync(fullPath, "utf8").split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eqIdx = line.indexOf("=");
      if (eqIdx === -1) continue;

      const key = line.slice(0, eqIdx).trim();
      if (key !== "CAPACITOR_SERVER_URL") continue;

      let value = line.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1).trim();
      }
      if (value) return value;
    }
  }

  return undefined;
}

const serverUrl = loadServerUrlFromEnv();
const isLocalHttp = Boolean(serverUrl && serverUrl.startsWith("http://"));

const config: CapacitorConfig = {
  appId: "com.kasku.financetracker",
  appName: "KasKu",
  webDir: "capacitor-public",
  ...(serverUrl
    ? {
        server: {
          url: serverUrl,
          cleartext: isLocalHttp,
        },
      }
    : {}),
  android: {
    allowMixedContent: false,
    backgroundColor: "#f8f9fb",
  },
};

export default config;
