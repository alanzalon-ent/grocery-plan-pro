import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Low-frequency safety net in case the realtime socket drops silently. */
export const FALLBACK_REFETCH_MS = 120_000;

/**
 * Live order updates. Any insert/update on orders or order_status_history
 * refreshes the order lists and the open order detail, replacing the old
 * 30-second polling loop. RLS still decides which rows a viewer receives.
 */
export function useRealtimeOrders(enabled = true) {
  const queryClient = useQueryClient();

  React.useEffect(() => {
    if (!enabled) return;

    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-order"] });
      void queryClient.invalidateQueries({ queryKey: ["my-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
    };

    const channel = supabase
      .channel("orders-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, refresh)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "order_status_history" },
        refresh,
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient, enabled]);
}
