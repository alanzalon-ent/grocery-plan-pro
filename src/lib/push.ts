import {
  getPushPublicKey,
  removePushSubscription,
  savePushSubscription,
} from "@/lib/push.functions";
import {
  currentNativePushState,
  disableNativePush,
  enableNativePush,
  isNativeApp,
} from "@/lib/native-push";

export type PushState = "unsupported" | "blocked" | "enabled" | "disabled";

const SW_URL = "/sw.js?v=5";

export function pushSupported() {
  if (isNativeApp()) return true;
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(normalized);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

function keyToBase64(key: ArrayBuffer | null) {
  if (!key) return "";
  const bytes = new Uint8Array(key);
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return window.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Registers the push-only service worker (no caching, no offline behaviour). */
export async function ensurePushWorker(): Promise<ServiceWorkerRegistration | null> {
  if (isNativeApp()) return null; // native shell uses FCM, not a service worker
  if (!pushSupported()) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration(SW_URL);
    const registration = existing ?? (await navigator.serviceWorker.register(SW_URL));
    // Pick up a newer worker without touching any cached app data.
    void registration.update();
    await navigator.serviceWorker.ready;
    return registration;
  } catch {
    return null;
  }
}

export async function currentPushState(): Promise<PushState> {
  if (isNativeApp()) return currentNativePushState();
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const registration = await navigator.serviceWorker.getRegistration(SW_URL);
  const sub = await registration?.pushManager.getSubscription();
  if (sub && Notification.permission === "granted") return "enabled";
  return "disabled";
}

export async function enableDevicePush(): Promise<{ ok: boolean; state: PushState; error?: string }> {
  if (isNativeApp()) return enableNativePush();
  if (!pushSupported()) return { ok: false, state: "unsupported" };


  const permission = await Notification.requestPermission();
  if (permission === "denied") return { ok: false, state: "blocked" };
  if (permission !== "granted") return { ok: false, state: "disabled" };

  const registration = await ensurePushWorker();
  if (!registration) {
    return { ok: false, state: "unsupported", error: "Background notifications are unavailable here." };
  }

  const { publicKey } = await getPushPublicKey();
  if (!publicKey) {
    return { ok: false, state: "disabled", error: "Push is not configured on the server yet." };
  }

  try {
    const existing = await registration.pushManager.getSubscription();
    const subscription =
      existing ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      }));

    const result = await savePushSubscription({
      data: {
        endpoint: subscription.endpoint,
        p256dh: keyToBase64(subscription.getKey("p256dh")),
        auth: keyToBase64(subscription.getKey("auth")),
        userAgent: navigator.userAgent.slice(0, 200),
      },
    });
    if (!result.ok) return { ok: false, state: "disabled", error: result.error };
    return { ok: true, state: "enabled" };
  } catch (error) {
    return {
      ok: false,
      state: "disabled",
      error: error instanceof Error ? error.message : "Could not turn on device notifications.",
    };
  }
}

export async function disableDevicePush(): Promise<{ ok: boolean; state: PushState }> {
  if (isNativeApp()) return disableNativePush();
  if (!pushSupported()) return { ok: false, state: "unsupported" };
  const registration = await navigator.serviceWorker.getRegistration(SW_URL);
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await removePushSubscription({ data: { endpoint: subscription.endpoint } });
    await subscription.unsubscribe();
  }
  return { ok: true, state: Notification.permission === "denied" ? "blocked" : "disabled" };
}
