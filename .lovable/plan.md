# Final Pre-Android Audit — De Silva Mini Mart (read only, nothing changed)

## What the project is today

- TanStack Start v1 + React 19 + Vite 8, Tailwind v4, shadcn/ui. Routes are file-based under `src/routes` (storefront, `/login`, `_authenticated/account.*`, `_authenticated/admin.*`, plus `sitemap[.]xml.ts` and no `api/` routes).
- Backend is Lovable Cloud (Supabase): client at `src/integrations/supabase/client.ts`, RPCs (`get_catalog`, `place_order`, `my_auth_status`, `record_full_verification`), realtime notifications, RLS.
- **39 `createServerFn` declarations** across `src/lib/*.functions.ts` (admin 20, storefront 7, account 4, auth 3, store-account 3, credentials 2). Most are behind `requireSupabaseAuth`; `credentials.functions.ts` reads `process.env` server-side. Route loaders (`/`, `/shop`, `/cart`, `/checkout`, `/product/$slug`, `/about`) prefetch through these.
- PWA: manifest-only (`public/manifest.webmanifest`, `app-icon-192.png`, `app-icon-maskable.png`, `favicon.png`). **No service worker, no `vite-plugin-pwa`, no offline cache.**
- Browser-only APIs in use: `localStorage` (printer settings/log, PIN, notification dedupe, Supabase session), `window.print()`, `AudioContext` chime, `Notification` permission, `navigator.onLine` (OfflineBanner), `navigator.usb`/`navigator.bluetooth` only for capability *detection* (nothing implemented).

## Answers

**A. Is the project ready for Capacitor? Not as-is.** Capacitor ships a *static* web bundle inside the APK; there is no Node/Worker runtime in the app. Every `createServerFn` call would 404 because there is no server bundled. This is the single real blocker. Two ways out:
1. **Recommended: keep the server, ship a thin native shell.** The Android app loads the published Lovable site (`https://grocery-plan-pro.lovable.app`) — server functions, SSR, loaders and auth all keep working unchanged. Done either via Capacitor with `server.url`, or via a Trusted Web Activity (TWA / Bubblewrap).
2. **Full offline-capable APK**: port all 39 server functions to direct Supabase client calls + RPCs, drop SSR (`ssr: false` everywhere), and build a static SPA. This is a large rewrite of the data layer and re-opens the price-protection design (`get_catalog` server-side pricing), so it is not recommended for V1.

**B. Packages required** (option 1, Capacitor shell): `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, plus optional `@capacitor/app`, `@capacitor/status-bar`, `@capacitor/splash-screen`, `@capacitor/browser`. Notifications: `@capacitor/push-notifications` (+ Firebase) or `@capacitor/local-notifications`. Printing: a community ESC/POS plugin or a custom plugin. TWA route needs no npm packages at all — only Bubblewrap/Android Studio.

**C. Files that would change** (option 1): new `capacitor.config.ts`, new `android/` folder, `package.json` scripts, app icons/splash under `android/app/src/main/res`. Optionally `src/components/store/StoreShell.tsx` for Android back-button handling and `src/lib/printer.ts` for a native transport. No route, backend, auth or UI logic must change.

**D. Android permissions:** `INTERNET` (default). Add only if used — `POST_NOTIFICATIONS` (Android 13+) for push, `BLUETOOTH_CONNECT`/`BLUETOOTH_SCAN` + `ACCESS_FINE_LOCATION` for Bluetooth thermal printers, `ACCESS_NETWORK_STATE` for the offline banner.

**E. Printer:** yes for real thermal printing. Today only the OS print dialog path is implemented; `window.print()` inside a WebView does **not** open Android's print UI unless the shell wires `PrintManager`, and USB/Bluetooth/LAN transports need a native plugin (ESC/POS over Bluetooth SPP or TCP :9100). Practical Android options: Mopria/Android print via a native bridge, or a Bluetooth ESC/POS plugin.

**F. Notifications:** current system is in-app + realtime + `Notification` API — works only while the app is open. Background/closed-app delivery on Android needs FCM: a Firebase project, `google-services.json`, `@capacitor/push-notifications`, a device-token table, and a server-side sender triggered by the existing order-status events. Foreground realtime toasts keep working with no change.

**G. Supabase backend: yes, unchanged.** RLS, RPCs, realtime and auth all work from a WebView. Only additions would be a push-token table and OAuth redirect/deep-link config if social login is added later.

**H. APK without Lovable runtime:** Only in option 2 (static SPA), and even then the app still calls the Supabase URL. In option 1 the APK depends on the Lovable-hosted site being online — the *editor* runtime (`lovable.js`, preview error hooks in `src/lib/lovable-error-reporting.ts`) is dev/preview-only and is not in the production bundle, so there is no Lovable code inside the APK either way.

**I. Expected blockers**
1. Server functions have no host inside a static bundle (biggest).
2. Session storage: Supabase session lives in `localStorage`; WebView storage must not be cleared on app update, and the 2-month re-auth rule (`last_full_auth_at`) still applies.
3. No service worker → no offline shell; the app shows the offline banner and little else without a connection.
4. Printing and background notifications both need native work.
5. Play Store: TWA requires Digital Asset Links on a domain you control; a WebView-only wrapper with no native value risks policy rejection.
6. Safe-area/back-button/status-bar polish for standalone Android.

**J. Implementation steps (not executed)**
1. Decide shell strategy: Capacitor `server.url` vs TWA.
2. Add Capacitor + Android platform, generate `android/`, icons and splash.
3. Point the shell at the published URL; verify login, checkout, admin orders, realtime.
4. Add Android back-button and status-bar handling.
5. Optional FCM: Firebase project, token table, server sender on order-status change.
6. Optional printing: choose Bluetooth ESC/POS plugin or native print bridge; add a transport in `src/lib/printer.ts`.
7. Sign, test on phone + tablet, produce AAB/APK.

## Recommendation

Ship the Android app as a **thin Capacitor shell pointing at the published site** (1–2 sessions of work). Treat native printing and FCM push as separate follow-up phases. Do **not** attempt the full static-SPA rewrite for V1 — it would mean re-writing all 39 server functions and re-designing SAKADA price protection.

No files were modified during this audit.
