import * as React from "react";
import { supabase } from "@/integrations/supabase/client";

export type AppNotification = {
  id: string;
  audience: "customer" | "admin";
  kind: "new_order" | "order_status" | "sakada_application";
  title: string;
  body: string;
  order_id: string | null;
  order_number: string | null;
  store_id: string | null;
  data: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
};

/** Customer-facing copy per existing order status (no new statuses are introduced). */
export const STATUS_MESSAGES: Record<string, string> = {
  pending: "Order received. Waiting for the store to accept it.",
  confirmed: "Your order has been accepted.",
  preparing: "Your order is now being prepared.",
  ready: "Your order is ready for pickup.",
  completed:
    "Your order has been completed. Thank you for ordering from De Silva Mini Mart!",
  cancelled: "Your order has been cancelled.",
};

const SEEN_KEY = "dsm.notifications.seen";
const SEEN_LIMIT = 300;

/** Ids we have already alerted for on this device — survives refresh, reconnect and reopen. */
function loadSeen(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(SEEN_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function saveSeen(seen: Set<string>) {
  if (typeof window === "undefined") return;
  try {
    const list = Array.from(seen).slice(-SEEN_LIMIT);
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable — dedupe still holds for this session */
  }
}

let audioCtx: AudioContext | null = null;
let audioUnlocked = false;

function audioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  audioCtx = audioCtx ?? new Ctor();
  return audioCtx;
}

/**
 * Android/Chrome keeps an AudioContext suspended until the page has seen a real
 * gesture. Admin devices often sit idle on the order board, so the chime was
 * scheduled into a suspended context and never played. Unlock on first touch.
 */
export function primeNotificationAudio() {
  if (typeof window === "undefined" || audioUnlocked) return;
  const unlock = () => {
    audioUnlocked = true;
    const ctx = audioContext();
    if (ctx && ctx.state === "suspended") void ctx.resume();
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
    window.removeEventListener("touchstart", unlock);
  };
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock);
  window.addEventListener("touchstart", unlock, { passive: true });
}

function scheduleChime(ctx: AudioContext) {
  const now = ctx.currentTime;
  [880, 1320].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now + i * 0.16);
    gain.gain.exponentialRampToValueAtTime(0.25, now + i * 0.16 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.15);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + i * 0.16);
    osc.stop(now + i * 0.16 + 0.18);
  });
}

/** Device-local preference for the in-app (foreground) chime. */
const SOUND_KEY = "dsm.notifications.sound";

export function isSoundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  return window.localStorage.getItem(SOUND_KEY) !== "off";
}

export function setSoundEnabled(on: boolean) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(SOUND_KEY, on ? "on" : "off");
}

/** Short two-tone chime for foreground alerts (tray pushes use the OS sound). */
export function playNotificationSound(force = false) {
  try {
    if (!force && !isSoundEnabled()) return;
    const ctx = audioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume().then(() => scheduleChime(ctx)).catch(() => undefined);
      return;
    }
    scheduleChime(ctx);
  } catch {
    /* audio blocked — in-app toast still fires */
  }
}


export function notificationPermission(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

export async function requestNotificationPermission() {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported" as const;
  return Notification.requestPermission();
}

/** One alert per notification id per tab, shared by realtime and service-worker push. */
const alerted = new Set<string>();
export function claimAlert(id: string): boolean {
  if (!id || alerted.has(id)) return false;
  alerted.add(id);
  return true;
}

/**
 * Foreground tray notification. Installed Android PWAs reject `new Notification()`,
 * so the service-worker registration is used whenever one is available. Skipped
 * entirely when this device has a push subscription — the server push already
 * produced a real tray entry and we must not duplicate it.
 */
async function showSystemNotification(n: AppNotification) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.getRegistration("/sw.js");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) return; // server push handles the tray entry
      if (registration) {
        await registration.showNotification(n.title, {
          body: n.body,
          icon: "/app-icon-192.png?v=4",
          badge: "/app-icon-64.png?v=4",
          tag: n.id,
          data: { route: notificationHref(n) },
        });
        return;
      }
    }
    const sys = new Notification(n.title, {
      body: n.body,
      icon: "/app-icon-192.png?v=4",
      tag: n.id,
    });
    sys.onclick = () => {
      window.focus();
      window.location.href = notificationHref(n);
    };
  } catch {
    /* system notifications unavailable */
  }
}


export function notificationHref(n: AppNotification): string {
  if (n.kind === "sakada_application") {
    return n.audience === "admin" ? "/admin/stores" : "/account/store";
  }
  if (n.audience === "admin") return n.order_id ? `/admin/order/${n.order_id}` : "/admin";
  // Customers land on the exact order inside the single order-history screen.
  return n.order_number ? `/orders?order=${encodeURIComponent(n.order_number)}` : "/orders?order=";
}

export function useNotifications(userId: string | null | undefined, enabled = true) {
  const [items, setItems] = React.useState<AppNotification[]>([]);
  const [loading, setLoading] = React.useState(true);
  const seenRef = React.useRef<Set<string>>(new Set());
  const idsRef = React.useRef<Set<string>>(new Set());

  const push = React.useCallback((n: AppNotification, alert: boolean) => {
    if (idsRef.current.has(n.id)) return; // realtime reconnect / refetch overlap
    idsRef.current.add(n.id);
    setItems((prev) => [n, ...prev].slice(0, 100));

    if (!alert) return;
    if (seenRef.current.has(n.id)) return; // already alerted on this device
    if (!claimAlert(n.id)) return; // a service-worker push already alerted for it
    seenRef.current.add(n.id);
    saveSeen(seenRef.current);
    playNotificationSound();
    void showSystemNotification(n);

    window.dispatchEvent(new CustomEvent("dsm:notification", { detail: n }));
  }, []);

  React.useEffect(() => {
    if (!enabled || !userId) {
      setItems([]);
      setLoading(false);
      idsRef.current = new Set();
      return;
    }

    let active = true;
    seenRef.current = loadSeen();
    idsRef.current = new Set();

    const load = async () => {
      const { data } = await supabase
        .from("notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
      if (!active) return;
      const rows = (data ?? []) as unknown as AppNotification[];
      // History load never alerts; it only rebuilds the inbox.
      rows.forEach((row) => {
        idsRef.current.add(row.id);
        seenRef.current.add(row.id);
      });
      saveSeen(seenRef.current);
      setItems(rows);
      setLoading(false);
    };

    void load();

    // Private per-user stream: rows are additionally filtered by RLS.
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `recipient_id=eq.${userId}`,
        },
        (payload) => {
          if (!active) return;
          push(payload.new as unknown as AppNotification, true);
        },
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [userId, enabled, push]);

  const markRead = React.useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;
    const stamp = new Date().toISOString();
    setItems((prev) => prev.map((n) => (ids.includes(n.id) ? { ...n, read_at: stamp } : n)));
    await supabase.from("notifications").update({ read_at: stamp }).in("id", ids);
  }, []);

  const unread = items.filter((n) => !n.read_at).length;

  return { items, unread, loading, markRead };
}
