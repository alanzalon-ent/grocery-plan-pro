import * as React from "react";
import { useNavigate } from "@tanstack/react-router";
import { Bell, BellRing } from "lucide-react";
import { toast } from "sonner";
import { formatOrderNo } from "@/lib/format";
import { useSession } from "@/lib/use-session";
import { currentPushState, enableDevicePush, ensurePushWorker } from "@/lib/push";
import { initNativePushListeners, isNativeApp } from "@/lib/native-push";

import {
  claimAlert,
  notificationHref,
  notificationPermission,
  primeNotificationAudio,
  requestNotificationPermission,
  useNotifications,
  type AppNotification,
} from "@/lib/notifications";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

function relative(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

export function NotificationBell({ audience }: { audience: "customer" | "admin" }) {
  const { user } = useSession();
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);
  const [permission, setPermission] = React.useState<string>("unsupported");
  const { items, markRead } = useNotifications(user?.id, Boolean(user));

  React.useEffect(() => {
    setPermission(notificationPermission());
    primeNotificationAudio();
  }, []);

  // Keep the push worker registered/updated when this device already opted in,
  // and silently restore a subscription that expired or was dropped by the browser.
  React.useEffect(() => {
    if (!user) return;
    if (isNativeApp()) return; // native shell has no service worker
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    void (async () => {
      await ensurePushWorker();
      const state = await currentPushState();
      if (state === "disabled") await enableDevicePush();
    })();
  }, [user]);

  // Native Android app: route notification taps and stop foreground pushes
  // from double-alerting alongside the realtime in-app alert.
  React.useEffect(() => {
    if (!isNativeApp() || !user) return;
    void initNativePushListeners({
      navigate: (route) => navigate({ to: route }),
      // Foreground native pushes show no tray entry, so the existing realtime
      // in-app alert stays the single alert — nothing extra to do here.
    });
  }, [user, navigate]);


  // Messages from the push worker: navigation on tap, and alert dedupe.
  React.useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as
        | { type?: string; route?: string; payload?: { notification_id?: string } }
        | null;
      if (data?.type === "dsm:navigate" && data.route) {
        navigate({ to: data.route });
      }
      if (data?.type === "dsm:push") {
        // The tray push already alerted this device; stop realtime doubling it.
        const id = data.payload?.notification_id;
        if (id) claimAlert(id);
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [navigate]);


  // In-app toast for every live event (fired once per notification id).
  React.useEffect(() => {
    const handler = (event: Event) => {
      const n = (event as CustomEvent<AppNotification>).detail;
      toast(`🔔 ${n.title}`, {
        description: n.body,
        action: {
          label: "View",
          onClick: () => navigate({ to: notificationHref(n) }),
        },
      });
    };
    window.addEventListener("dsm:notification", handler);
    return () => window.removeEventListener("dsm:notification", handler);
  }, [navigate]);


  if (!user) return null;

  const visible = items.filter((n) => n.audience === audience);
  const visibleUnread = visible.filter((n) => !n.read_at).length;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative rounded-full"
          aria-label={`Notifications${visibleUnread ? ` (${visibleUnread} unread)` : ""}`}
        >
          {visibleUnread > 0 ? (
            <BellRing className="size-5 text-highlight" />
          ) : (
            <Bell className="size-5" />
          )}
          {visibleUnread > 0 && (
            <Badge className="absolute -top-0.5 -right-0.5 h-4 min-w-4 justify-center rounded-full bg-highlight px-1 text-[10px] leading-none text-highlight-foreground">
              {visibleUnread}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,90vw)] p-0">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <p className="font-display text-sm font-700">Notifications</p>
          {visibleUnread > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto h-7 rounded-full text-xs"
              onClick={() => void markRead(visible.filter((n) => !n.read_at).map((n) => n.id))}
            >
              Mark all read
            </Button>
          )}
        </div>

        {permission === "default" && (
          <button
            className="w-full border-b border-border bg-accent/50 px-4 py-2 text-left text-xs text-muted-foreground"
            onClick={async () => {
              const result = await requestNotificationPermission();
              setPermission(String(result));
            }}
          >
            Turn on device notifications for order updates →
          </button>
        )}

        <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto">
          {visible.length === 0 && (
            <li className="px-4 py-8 text-center text-sm text-muted-foreground">
              No notifications yet.
            </li>
          )}
          {visible.map((n) => (
            <li key={n.id}>
              <button
                className={`block w-full px-4 py-3 text-left transition-colors hover:bg-accent/60 ${
                  n.read_at ? "" : "bg-highlight/10"
                }`}
                onClick={() => {
                  void markRead([n.id]);
                  setOpen(false);
                  navigate({ to: notificationHref(n) });
                }}
              >
                <p className="text-sm font-medium">
                  {n.kind === "order_status" ? "" : "🔔 "}
                  {n.title}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">{n.body}</p>
                <p className="mt-1 text-[10px] text-muted-foreground">
                  {formatOrderNo(n.data?.["display_no"] as number | null | undefined) ? `${formatOrderNo(n.data?.["display_no"] as number | null | undefined)} · ` : ""}
                  {relative(n.created_at)}
                </p>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
