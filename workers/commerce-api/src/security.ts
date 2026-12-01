/** Crypto helpers (Web Crypto only, available in Workers and Node). Nothing here logs. */

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]*$/.test(hex)) return null;
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function hmacKey(secret: string, usage: "sign" | "verify"): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [usage]);
}

/** HMAC-SHA256 as lowercase hex. */
export async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await hmacKey(secret, "sign");
  return toHex(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
}

/** Constant-time check of a message against a stored HMAC hex (uses WebCrypto verify). */
export async function hmacMatches(secret: string, message: string, expectedHex: string): Promise<boolean> {
  const sig = fromHex(expectedHex);
  if (!sig) return false;
  const key = await hmacKey(secret, "verify");
  return crypto.subtle.verify("HMAC", key, sig, enc.encode(message));
}

/**
 * Constant-time check of an HMAC-SHA256 hex signature over RAW BYTES (webhooks). The body is never decoded,
 * parsed or re-serialised before this check.
 */
export async function hmacMatchesBytes(secret: string, body: Uint8Array, signatureHex: string): Promise<boolean> {
  const sig = fromHex(signatureHex);
  if (!sig || sig.length !== 32) return false;
  const key = await hmacKey(secret, "verify");
  return crypto.subtle.verify("HMAC", key, sig, body as Uint8Array<ArrayBuffer>);
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>));
}

/** Uniform six-digit code from the CSPRNG, using rejection sampling to avoid modulo bias. */
export function generateOtp(): string {
  const range = 1_000_000;
  const limit = Math.floor(0x1_0000_0000 / range) * range;
  const buf = new Uint32Array(1);
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= limit);
  return String(buf[0] % range).padStart(6, "0");
}

/** 256-bit random token, base64url. */
export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** `bytes` of CSPRNG output, hex encoded. Default 96 bits (ordinary row ids). Download token rows use 256 bits. */
export function randomId(prefix: string, byteLength = 12): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  return `${prefix}_${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
