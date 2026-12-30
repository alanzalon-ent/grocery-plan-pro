/**
 * Native Android (Capacitor) device notifications.
 *
 * This module is used ONLY when the app runs inside the Capacitor APK shell.
 * Browser and installed-PWA behaviour is untouched and still handled by the
 * Web Push code in `src/lib/push.ts`.
 */
import type { PushState } from "@/lib/push";
import {
  removeNativePushToken,
  saveNativePushToken,
} from "@/lib/push.functions";

const TOKEN_KEY = "dsm.native.pushToken";

type CapacitorGlobal = {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
};

function capacitor(): CapacitorGlobal | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
}

/** True only inside the native Android/iOS Capacitor shell. */
export function isNativeApp(): boolean {
  return Boolean(capacitor()?.isNativePlatform?.());
}

/**
 * True inside the De Silva Mini Mart Android app (plain WebView shell,
 * identified by the user-agent token MainActivity appends). This shell has
 * no FCM bridge yet and WebView has no PushManager, so device push cannot
 * be enabled from inside the app — the UI must say so honestly instead of
 * offering an Enable button that can never work.
 */
export function isAndroidShell(): boolean {
  return (
    typeof navigator !== "undefined" && navigator.userAgent.includes("DeSilvaMiniMart-Android/")
  );
}

export function nativePlatform(): string {
  return capacitor()?.getPlatform?.() ?? "android";
}

async function pushPlugin() {
  const mod = await import("@capacitor/push-notifications");
  return mod.PushNotifications;
}

function storedToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function rememberToken(token: string | null) {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** Waits for the FCM registration token produced by `register()`. */
async function registerForToken(timeoutMs = 15000): Promise<string | null> {
  const PushNotifications = await pushPlugin();
  return new Promise<string | null>((resolve) => {
    let settled = false;
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      void regHandle.then((h) => h.remove()).catch(() => undefined);
      void errHandle.then((h) => h.remove()).catch(() => undefined);
      resolve(value);
    };

    const regHandle = PushNotifications.addListener("registration", (token) => {
      finish(token.value || null);
    });
    const errHandle = PushNotifications.addListener("registrationError", () => finish(null));

    void PushNotifications.register().catch(() => finish(null));
    setTimeout(() => finish(null), timeoutMs);
  });
}

export async function currentNativePushState(): Promise<PushState> {
  if (!isNativeApp()) return "unsupported";
  try {
    const PushNotifications = await pushPlugin();
    const { receive } = await PushNotifications.checkPermissions();
    if (receive === "denied") return "blocked";
    if (receive !== "granted") return "disabled";
    return storedToken() ? "enabled" : "disabled";
  } catch {
    return "unsupported";
  }
}

export async function enableNativePush(): Promise<{
  ok: boolean;
  state: PushState;
  error?: string;
}> {
  if (!isNativeApp()) return { ok: false, state: "unsupported" };
  try {
    const PushNotifications = await pushPlugin();
    let { receive } = await PushNotifications.checkPermissions();
    if (receive === "prompt" || receive === "prompt-with-rationale") {
      receive = (await PushNotifications.requestPermissions()).receive;
    }
    if (receive === "denied") return { ok: false, state: "blocked" };
    if (receive !== "granted") return { ok: false, state: "disabled" };

    const token = await registerForToken();
    if (!token) {
      return {
        ok: false,
        state: "disabled",
        error: "Could not register this device for notifications. Please try again.",
      };
    }

    const result = await saveNativePushToken({
      data: {
        token,
        platform: nativePlatform(),
        deviceLabel: navigator.userAgent.slice(0, 200),
      },
    });
    if (!result.ok) return { ok: false, state: "disabled", error: result.error };

    rememberToken(token);
    return { ok: true, state: "enabled" };
  } catch (error) {
    return {
      ok: false,
      state: "disabled",
      error: error instanceof Error ? error.message : "Could not turn on device notifications.",
    };
  }
}

export async function disableNativePush(): Promise<{ ok: boolean; state: PushState }> {
  if (!isNativeApp()) return { ok: false, state: "unsupported" };
  const token = storedToken();
  try {
    if (token) await removeNativePushToken({ data: { token } });
  } catch {
    /* offline — the token is deactivated on the next successful call */
  }
  rememberToken(null);
  try {
    const PushNotifications = await pushPlugin();
    await PushNotifications.removeAllDeliveredNotifications();
    const { receive } = await PushNotifications.checkPermissions();
    return { ok: true, state: receive === "denied" ? "blocked" : "disabled" };
  } catch {
    return { ok: true, state: "disabled" };
  }
}

let listenersReady = false;

/**
 * Wires native notification taps to the existing in-app routes and keeps
 * foreground native notifications from double-alerting alongside realtime.
 */
export async function initNativePushListeners(handlers: {
  navigate: (route: string) => void;
  onForeground?: (payload: Record<string, unknown>) => void;
}) {
  if (!isNativeApp() || listenersReady) return;
  listenersReady = true;
  try {
    const PushNotifications = await pushPlugin();

    await PushNotifications.addListener("registration", (token) => {
      // Token rotation: keep the server copy current for this device.
      if (!token.value || token.value === storedToken()) return;
      rememberToken(token.value);
      void saveNativePushToken({
        data: {
          token: token.value,
          platform: nativePlatform(),
          deviceLabel: navigator.userAgent.slice(0, 200),
        },
      });
    });

    await PushNotifications.addListener("pushNotificationActionPerformed", (action) => {
      const data = (action.notification.data ?? {}) as Record<string, unknown>;
      const route = typeof data["route"] === "string" ? data["route"] : null;
      if (route) handlers.navigate(route);
    });

    await PushNotifications.addListener("pushNotificationReceived", (notification) => {
      const data = (notification.data ?? {}) as Record<string, unknown>;
      handlers.onForeground?.(data);
    });
  } catch {
    listenersReady = false;
  }
}
