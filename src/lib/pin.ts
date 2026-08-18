/**
 * Quick PIN — device-local unlock for an existing signed-in session.
 *
 * The PIN is never sent to the server, never stored in plaintext and can never
 * create a session on its own: it only reveals the app for a session that the
 * Supabase client already holds on this device.
 */

const SALT_KEY = "dsm.pin.salt";
const HASH_KEY = "dsm.pin.hash";
const FAILS_KEY = "dsm.pin.fails";
const UNLOCK_KEY = "dsm.pin.unlocked";

export const MAX_PIN_ATTEMPTS = 5;

function ls(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function toHex(buffer: ArrayBuffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function hashPin(pin: string, saltHex: string) {
  const encoder = new TextEncoder();
  const salt = Uint8Array.from(saltHex.match(/.{2}/g) ?? [], (b) => parseInt(b, 16));
  const key = await crypto.subtle.importKey("raw", encoder.encode(pin), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 150_000, hash: "SHA-256" },
    key,
    256,
  );
  return toHex(bits);
}

export function isPinEnabled(): boolean {
  const store = ls();
  return Boolean(store?.getItem(HASH_KEY) && store.getItem(SALT_KEY));
}

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

export async function setPin(pin: string): Promise<void> {
  const store = ls();
  if (!store || !isValidPinFormat(pin)) return;
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)).buffer);
  const hash = await hashPin(pin, salt);
  store.setItem(SALT_KEY, salt);
  store.setItem(HASH_KEY, hash);
  store.removeItem(FAILS_KEY);
  markUnlocked();
}

export function clearPin(): void {
  const store = ls();
  if (!store) return;
  store.removeItem(SALT_KEY);
  store.removeItem(HASH_KEY);
  store.removeItem(FAILS_KEY);
  store.removeItem(UNLOCK_KEY);
}

export function attemptsRemaining(): number {
  const store = ls();
  const fails = Number(store?.getItem(FAILS_KEY) ?? 0);
  return Math.max(0, MAX_PIN_ATTEMPTS - fails);
}

export type PinResult = { ok: true } | { ok: false; remaining: number; lockedOut: boolean };

export async function verifyPin(pin: string): Promise<PinResult> {
  const store = ls();
  const salt = store?.getItem(SALT_KEY);
  const expected = store?.getItem(HASH_KEY);
  if (!store || !salt || !expected) return { ok: false, remaining: 0, lockedOut: true };

  const actual = await hashPin(pin, salt);
  if (actual === expected) {
    store.removeItem(FAILS_KEY);
    markUnlocked();
    return { ok: true };
  }

  const fails = Number(store.getItem(FAILS_KEY) ?? 0) + 1;
  store.setItem(FAILS_KEY, String(fails));
  const remaining = Math.max(0, MAX_PIN_ATTEMPTS - fails);
  if (remaining === 0) {
    clearPin();
    return { ok: false, remaining: 0, lockedOut: true };
  }
  return { ok: false, remaining, lockedOut: false };
}

/* ---- unlock state (per browser tab) ---- */

export function markUnlocked(): void {
  try {
    window.sessionStorage.setItem(UNLOCK_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function isUnlocked(): boolean {
  try {
    return window.sessionStorage.getItem(UNLOCK_KEY) === "1";
  } catch {
    return true;
  }
}

export function lockNow(): void {
  try {
    window.sessionStorage.removeItem(UNLOCK_KEY);
  } catch {
    /* ignore */
  }
}
