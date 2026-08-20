import * as React from "react";
import { WifiOff } from "lucide-react";

/**
 * Connection status strip. Purely informational — no offline ordering.
 */
export function OfflineBanner() {
  const [offline, setOffline] = React.useState(false);

  React.useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 bg-destructive px-3 py-1.5 text-xs font-medium text-destructive-foreground"
    >
      <WifiOff className="size-3.5" />
      Offline — connection lost. Orders can only be placed while connected.
    </div>
  );
}
