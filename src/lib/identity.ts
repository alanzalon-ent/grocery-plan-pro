/**
 * Single sign-in identifier → auth email mapping.
 *
 * Customers sign in with their mobile number, the store owner signs in with an
 * account name, and either may use a real email. All three resolve to one
 * deterministic auth email so there is exactly one credential per account.
 */
import { normalizePhMobile } from "./phone";

export const LOCAL_IDENTITY_DOMAIN = "desilva.local";

export function slugifyAccount(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Returns the auth email for a typed identifier, or null when unusable. */
export function identifierToEmail(raw: string): string | null {
  const value = (raw || "").trim();
  if (!value) return null;

  if (value.includes("@")) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value.toLowerCase() : null;
  }

  const mobile = normalizePhMobile(value);
  if (mobile) return `m${mobile.replace(/\D/g, "")}@${LOCAL_IDENTITY_DOMAIN}`;

  if (/\d/.test(value) && !/[a-z]/i.test(value)) return null; // digits that aren't a PH mobile

  const slug = slugifyAccount(value);
  return slug.length >= 3 ? `a-${slug}@${LOCAL_IDENTITY_DOMAIN}` : null;
}

/** True for internally generated emails that can never receive mail. */
export function isLocalIdentityEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.toLowerCase().endsWith(`@${LOCAL_IDENTITY_DOMAIN}`));
}

/** Mobile number encoded in a generated identity email, if any. */
export function mobileFromIdentityEmail(email: string | null | undefined): string | null {
  if (!isLocalIdentityEmail(email)) return null;
  const local = email!.split("@")[0] ?? "";
  const match = /^m(63\d{10})$/.exec(local);
  return match ? `+${match[1]}` : null;
}

/** What the user should see as their sign-in name. */
export function displayIdentifier(email: string | null | undefined): string {
  if (!email) return "";
  const mobile = mobileFromIdentityEmail(email);
  if (mobile) return mobile;
  if (isLocalIdentityEmail(email)) {
    const local = email.split("@")[0] ?? "";
    return local.replace(/^a-/, "").replace(/-/g, " ");
  }
  return email;
}
