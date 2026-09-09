import * as React from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";

/** Low-frequency safety net in case the realtime socket drops silently. */
export const FALLBACK_REFETCH_MS = 120_000;

/**
 * One shared realtime subscription, reference counted.
 *
 * Several screens (admin shell, order board, customer history) ask for live
 * orders at the same time. Each used to open its own `orders-live` channel,
 * duplicating the socket traffic and re-subscribing on every navigation. The
 * channel below is opened once for the first listener and closed when the last
 * one unmounts, so no listener is leaked or duplicated and order freshness is
 * unchanged.
 */
let channel: RealtimeChannel | null = null;
let refCount = 0;
const clients = new Set<QueryClient>();

function refresh() {
  clients.forEach((queryClient) => {
    void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-order"] });
    void queryClient.invalidateQueries({ queryKey: ["my-orders"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
  });
}

export function useRealtimeOrders(enabled = true) {
  const queryClient = useQueryClient();

  React.useEffect(() => {
    if (!enabled) return;

    clients.add(queryClient);
    refCount += 1;
    if (!channel) {
      channel = supabase
        .channel("orders-live")
        .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, refresh)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "order_status_history" },
          refresh,
        )
        .subscribe();
    }

    return () => {
      refCount -= 1;
      if (refCount <= 0) {
        refCount = 0;
        clients.clear();
        const open = channel;
        channel = null;
        if (open) void supabase.removeChannel(open);
      }
    };
  }, [queryClient, enabled]);
}
