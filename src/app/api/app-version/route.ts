import { NextResponse } from "next/server";

interface LatestApkInfo {
  versionCode: number | null;
  versionName: string | null;
  downloadUrl: string | null;
  releaseUrl: string | null;
}

function parseVersionCodeFromText(text: string): number | null {
  const m = /versionCode\s*[:=]\s*(\d+)/i.exec(text);
  if (m) return Number(m[1]);
  return null;
}

async function fetchGithubLatestApk(): Promise<LatestApkInfo | null> {
  const repo =
    process.env.GITHUB_REPO?.trim() || "richoyouknow/kasku-manager";
  if (!repo) return null;

  try {
    const res = await fetch(
      `https://api.github.com/repos/${repo}/releases/latest`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "KasKu-App",
        },
        next: { revalidate: 300 },
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      tag_name?: string;
      name?: string;
      body?: string;
      html_url?: string;
      assets?: Array<{ name?: string; browser_download_url?: string }>;
    };

    const apkAsset = (json.assets ?? []).find((a) =>
      String(a?.name ?? "").toLowerCase().endsWith(".apk")
    );
    if (!apkAsset?.browser_download_url) return null;

    const rawTag = String(json.tag_name ?? json.name ?? "").replace(
      /^(apk-)?v/i,
      ""
    );
    const versionCode =
      parseVersionCodeFromText(String(json.body ?? "")) ??
      parseVersionCodeFromText(String(json.name ?? ""));

    return {
      versionCode,
      versionName: rawTag || null,
      downloadUrl: apkAsset.browser_download_url,
      releaseUrl: json.html_url ?? null,
    };
  } catch {
    return null;
  }
}

export async function GET() {
  const webBuildId =
    process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ||
    process.env.VERCEL_DEPLOYMENT_ID ||
    process.env.NEXT_PUBLIC_APP_BUILD_ID ||
    "dev";

  const envCode = Number(process.env.LATEST_APK_VERSION_CODE || "");
  const envName = process.env.LATEST_APK_VERSION_NAME?.trim() || null;
  const envUrl = process.env.LATEST_APK_DOWNLOAD_URL?.trim() || null;

  let latestApk: LatestApkInfo | null = null;
  if (Number.isFinite(envCode) && envCode > 0 && envUrl) {
    latestApk = {
      versionCode: envCode,
      versionName: envName,
      downloadUrl: envUrl,
      releaseUrl: null,
    };
  } else {
    latestApk = await fetchGithubLatestApk();
  }

  return NextResponse.json(
    {
      webBuildId,
      latestApk,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
