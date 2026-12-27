// Public site origin for canonical/OG/share URLs. Set VITE_SITE_URL in
// Vercel once the production domain is known; the fallback is the expected
// Vercel subdomain.
export const SITE_URL: string =
  (import.meta.env["VITE_SITE_URL"] as string | undefined) ??
  "https://de-silva-mini-mart.vercel.app";
export const LOGO_URL = "/desilva-online-ordering-logo.png";
export const SHARE_IMAGE_URL = `${SITE_URL}/de-silva-logo-share.jpg`;
export const APP_NAME = "De Silva Mini Mart - Online Ordering";
export const STORE_NAME = "De Silva Mini Mart";
export const STORE_TAGLINE = "Your Daily Essentials, Always Here";
