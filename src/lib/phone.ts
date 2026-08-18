/** Philippine mobile number helpers — one canonical form for authentication. */

export function normalizePhMobile(input: string): string | null {
  const digits = (input || "").replace(/[^\d+]/g, "").replace(/^\+/, "+");
  const bare = digits.replace(/\D/g, "");

  let national: string | null = null;
  if (/^9\d{9}$/.test(bare)) national = bare;
  else if (/^09\d{9}$/.test(bare)) national = bare.slice(1);
  else if (/^639\d{9}$/.test(bare)) national = bare.slice(2);
  else if (/^00639\d{9}$/.test(bare)) national = bare.slice(4);

  return national ? `+63${national}` : null;
}

/** Display form: 0917 123 4567 */
export function formatPhMobile(e164: string | null | undefined): string {
  if (!e164) return "";
  const normalized = normalizePhMobile(e164);
  if (!normalized) return e164;
  const n = normalized.slice(3);
  return `0${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
}

export function isValidPhMobile(input: string): boolean {
  return normalizePhMobile(input) !== null;
}
