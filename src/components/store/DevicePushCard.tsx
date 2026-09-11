import * as React from "react";
import { toast } from "sonner";
import { BellRing, Loader2, Smartphone } from "lucide-react";
import {
  currentPushState,
  disableDevicePush,
  enableDevicePush,
  type PushState,
} from "@/lib/push";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getAppRuntimeMode, type AppRuntimeMode } from "@/lib/runtime-mode";

const LABEL: Record<PushState, string> = {
  enabled: "Enabled",
  disabled: "Not enabled",
  "permission-required": "Permission required",
  blocked: "Blocked",
  unsupported: "Unsupported",
};

export function DevicePushCard() {
  const [state, setState] = React.useState<PushState>("disabled");
  const [busy, setBusy] = React.useState(false);
  const [ready, setReady] = React.useState(false);
  const [runtime, setRuntime] = React.useState<AppRuntimeMode>("browser");

  React.useEffect(() => {
    setRuntime(getAppRuntimeMode());
    void currentPushState().then((next) => {
      setState(next);
      setReady(true);
    });
  }, []);

  const enable = async () => {
    setBusy(true);
    const result = await enableDevicePush();
    setState(result.state);
    setBusy(false);
    if (result.ok) toast.success("Device notifications are on for this device.");
    else if (result.state === "blocked") toast.error("Notifications are blocked for this app.");
    else toast.error(result.error ?? "Could not turn on device notifications.");
  };

  const disable = async () => {
    setBusy(true);
    const result = await disableDevicePush();
    setState(result.state);
    setBusy(false);
    if (result.ok) toast.success("This device will no longer get notifications.");
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center gap-2">
        <BellRing className="size-4 text-primary" />
        <h2 className="font-display text-sm font-700">Device notifications</h2>
        <Badge
          variant={state === "enabled" ? "default" : "outline"}
          className={`ml-auto text-[10px] ${state === "enabled" ? "bg-highlight text-highlight-foreground" : ""}`}
        >
          {LABEL[state]}
        </Badge>
      </div>

      <p className="mt-2 text-xs text-muted-foreground">
        Background device alerts use your phone's normal notification sound. The separate in-app
        sound works only while this app is open.
      </p>

      {state === "permission-required" && (
        <p className="mt-3 text-xs text-muted-foreground">
          Permission has not been requested. Tap Enable below when you are ready.
        </p>
      )}

      {state === "unsupported" && (
        <p className="mt-3 text-xs text-muted-foreground">
          {runtime === "native"
            ? "This Android app wrapper does not provide Web Push. Background notifications require a native Android build with Firebase Cloud Messaging, or the PWA installed through Chrome."
            : "This browser does not provide all secure Web Push APIs. On Android, open this site in Chrome and install it to your home screen."}
        </p>
      )}

      {state === "blocked" && (
        <p className="mt-3 rounded-xl bg-accent/60 p-3 text-xs text-muted-foreground">
          Notifications are turned off for this app. On Android open Settings → Apps → De Silva Mini
          Mart (or your browser's site settings) → Notifications, and allow them. Then come back and
          tap Enable.
        </p>
      )}

      {ready && state !== "unsupported" && (
        <div className="mt-3 flex gap-2">
          {state === "enabled" ? (
            <Button
              variant="outline"
              className="flex-1 rounded-full"
              disabled={busy}
              onClick={disable}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Smartphone className="size-4" />}
              Turn off on this device
            </Button>
          ) : (
            <Button className="flex-1 rounded-full" disabled={busy} onClick={enable}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />}
              Enable device notifications
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
