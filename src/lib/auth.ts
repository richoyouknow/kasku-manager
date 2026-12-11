export const SESSION_COOKIE_NAME = "kasku_session";
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 hari

function getSigningKeyMaterial(): string {
  const secret = process.env.SESSION_SECRET || "kasku-fallback-signing-secret";
  const pin = process.env.APP_ACCESS_PIN || "";
  return `${secret}:${pin}`;
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(message)
  );
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function verifyAccessPin(inputPin: string): boolean {
  const expectedPin = process.env.APP_ACCESS_PIN;
  if (!expectedPin) return false;
  return timingSafeEqual(inputPin.trim(), expectedPin.trim());
}

export async function createSessionToken(): Promise<string> {
  const expiresAt = Date.now() + SESSION_MAX_AGE_SECONDS * 1000;
  const payload = `v1.${expiresAt}`;
  const sig = await hmacSha256Hex(getSigningKeyMaterial(), payload);
  return `${payload}.${sig}`;
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;

  const [version, expiresAtStr, providedSig] = parts;
  if (version !== "v1") return false;

  const expiresAt = Number(expiresAtStr);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) {
    return false;
  }

  const payload = `${version}.${expiresAtStr}`;
  const expectedSig = await hmacSha256Hex(getSigningKeyMaterial(), payload);
  return timingSafeEqual(providedSig, expectedSig);
}
