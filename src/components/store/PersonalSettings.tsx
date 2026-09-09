import * as React from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronRight, Info, LogOut, ShieldCheck, Volume2 } from "lucide-react";
import { isSoundEnabled, playNotificationSound, setSoundEnabled } from "@/lib/notifications";
import { signOutEverything } from "@/lib/sign-out";
import { DevicePushCard } from "@/components/store/DevicePushCard";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";

const APP_NAME = "De Silva Mini Mart — Online Ordering";

/**
 * Device + personal settings that every signed-in staff member may manage.
 * Nothing here touches store-wide configuration or other people's accounts.
 */
export function PersonalSettings() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [sound, setSound] = React.useState(true);
  const [installed, setInstalled] = React.useState(false);

  React.useEffect(() => {
    setSound(isSoundEnabled());
    setInstalled(
      typeof window !== "undefined" &&
        (window.matchMedia("(display-mode: standalone)").matches ||
          (window.navigator as { standalone?: boolean }).standalone === true),
    );
  }, []);

  const toggleSound = (next: boolean) => {
    setSound(next);
    setSoundEnabled(next);
    if (next) playNotificationSound(true);
  };

  return (
    <div className="space-y-4">
      <DevicePushCard />

      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center gap-2">
          <Volume2 className="size-4 text-primary" />
          <h2 className="font-display text-sm font-700">Notification sound</h2>
          <Switch
            className="ml-auto"
            checked={sound}
            onCheckedChange={toggleSound}
            aria-label="In-app notification sound"
          />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Plays a short chime while the app is open. This is only for this device and does not change
          your phone's own notification sound.
        </p>
        <Button
          variant="outline"
          className="mt-3 h-10 rounded-full"
          onClick={() => {
            playNotificationSound(true);
            if (!sound) toast.message("Sound preview played. The in-app chime is currently off.");
          }}
        >
          Test sound
        </Button>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-primary" />
          <h2 className="font-display text-sm font-700">Account security</h2>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Change your password and manage the Quick PIN for this device.
        </p>
        <Link
          to="/account/security"
          className="mt-3 flex items-center gap-2 rounded-xl border border-border px-3 py-2.5 text-sm font-medium hover:bg-accent/50"
        >
          <span className="min-w-0 flex-1 truncate">Password & Quick PIN</span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center gap-2">
          <Info className="size-4 text-primary" />
          <h2 className="font-display text-sm font-700">App information</h2>
          <Badge variant="outline" className="ml-auto text-[10px]">
            {installed ? "Installed app" : "Browser"}
          </Badge>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{APP_NAME}</p>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4">
        <Button
          variant="outline"
          className="h-11 w-full gap-2 rounded-full"
          onClick={async () => {
            await signOutEverything(queryClient);
            navigate({ to: "/login", search: { redirect: "", mode: "signin" }, replace: true });
          }}
        >
          <LogOut className="size-4" /> Sign out
        </Button>
      </section>
    </div>
  );
}
