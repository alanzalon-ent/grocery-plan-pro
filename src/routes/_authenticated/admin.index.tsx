import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, ChefHat, PackageCheck, ChevronRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { listOrders, setOrderStatus } from "@/lib/admin.functions";
import { FALLBACK_REFETCH_MS } from "@/lib/use-realtime-orders";
import { formatDateTime, formatOrderNo, formatPeso } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DevicePushCard } from "@/components/store/DevicePushCard";


export const Route = createFileRoute("/_authenticated/admin/")({
  component: AdminOrdersBoard,
});

type OrderRow = {
  id: string;
  order_number: string;
  display_no: number | null;
  customer_name: string;
  mobile: string | null;
  total_cents: number;
  status: string;
  created_at: string;
  pricing_mode?: string | null;
  store_name_snapshot?: string | null;
};

function OrderCard({
  order,
  prominent,
  acceptingId,
  onAccept,
}: {
  order: OrderRow;
  prominent?: boolean | undefined;
  acceptingId: string | null;
  onAccept: (order: OrderRow) => void;
}) {
  const isSakada = (order.pricing_mode ?? "regular").toLowerCase() === "sakada";
  const isPending = order.status === "pending";
  const busy = acceptingId !== null;
  const accepting = acceptingId === order.id;

  return (
    <div
      className={`rounded-2xl border bg-card p-4 ${
        prominent ? "border-highlight/60 shadow-sm" : "border-border"
      }`}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <p className="truncate font-display text-base font-700">{formatOrderNo(order.display_no, order.order_number)}</p>
          <p className="truncate text-sm">{order.store_name_snapshot ?? order.customer_name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {formatDateTime(order.created_at)}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-display text-lg font-700 text-primary">
            {formatPeso(order.total_cents)}
          </p>
          <Badge
            variant={isSakada ? "default" : "outline"}
            className={`mt-1 text-[10px] ${isSakada ? "bg-highlight text-highlight-foreground" : ""}`}
          >
            {isSakada ? "SAKADA" : "REGULAR"}
          </Badge>
        </div>
      </div>

      {isPending ? (
        <div className="mt-3 flex gap-2">
          <Button
            asChild
            variant="outline"
            className={`h-11 min-w-0 flex-[3] rounded-full bg-card text-base ${busy ? "pointer-events-none opacity-50" : ""}`}
          >
            <Link to="/admin/order/$id" params={{ id: order.id }} aria-disabled={busy}>
              View details
            </Link>
          </Button>
          <Button
            className="h-11 min-w-0 flex-[2] rounded-full bg-leaf text-base text-leaf-foreground hover:bg-leaf/90"
            disabled={busy}
            onClick={() => onAccept(order)}
          >
            {accepting ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Accepting…
              </>
            ) : (
              "Accept"
            )}
          </Button>
        </div>
      ) : (
        <Button asChild className="mt-3 h-11 w-full rounded-full text-base">
          <Link to="/admin/order/$id" params={{ id: order.id }}>
            View details
          </Link>
        </Button>
      )}
    </div>
  );
}

function Section({
  title,
  icon,
  count,
  empty,
  orders,
  prominent,
  acceptingId,
  onAccept,
}: {
  title: string;
  icon: React.ReactNode;
  count: number;
  empty: string;
  orders: OrderRow[];
  prominent?: boolean | undefined;
  acceptingId: string | null;
  onAccept: (order: OrderRow) => void;
}) {
  return (
    <section>
      <div className="flex items-center gap-2">
        {icon}
        <h2 className="font-display text-lg font-700">{title}</h2>
        <Badge
          className={`ml-auto ${prominent ? "bg-highlight text-highlight-foreground" : ""}`}
          variant={prominent ? "default" : "outline"}
        >
          {count}
        </Badge>
      </div>
      {orders.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
          {empty}
        </p>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {orders.map((o) => (
            <OrderCard key={o.id} order={o} prominent={prominent} acceptingId={acceptingId} onAccept={onAccept} />
          ))}
        </div>
      )}
    </section>
  );
}

function AdminOrdersBoard() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["admin-orders"],
    queryFn: () => listOrders(),
    refetchInterval: FALLBACK_REFETCH_MS,
  });

  const acceptMutation = useMutation({
    mutationFn: async (order: OrderRow) => {
      const result = await setOrderStatus({ data: { id: order.id, status: "preparing" } });
      if (!result.ok) throw new Error(result.error);
    },
    onMutate: async (order) => {
      await queryClient.cancelQueries({ queryKey: ["admin-orders"] });
      const previous = queryClient.getQueryData<{ orders?: OrderRow[] }>(["admin-orders"]);
      queryClient.setQueryData<{ orders?: OrderRow[] }>(["admin-orders"], (old) =>
        old?.orders
          ? { ...old, orders: old.orders.map((o) => (o.id === order.id ? { ...o, status: "preparing" } : o)) }
          : old,
      );
      return { previous };
    },
    onError: (error, _order, context) => {
      if (context?.previous) queryClient.setQueryData(["admin-orders"], context.previous);
      toast.error(error instanceof Error ? error.message : "Could not accept the order.");
    },
    onSuccess: (_result, order) => {
      toast.success(`${formatOrderNo(order.display_no, order.order_number)} accepted and moved to Preparing.`);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
    },
  });

  if (isLoading || !data) return <p className="text-sm text-muted-foreground">Loading orders…</p>;

  const orders = (data.orders ?? []) as OrderRow[];
  const pending = orders.filter((o) => o.status === "pending");
  const preparing = orders.filter((o) => o.status === "confirmed" || o.status === "preparing");
  const ready = orders.filter((o) => o.status === "ready");

  const acceptingId = acceptMutation.isPending ? acceptMutation.variables?.id ?? null : null;

  return (
    <div className="space-y-7 pb-10">
      <h1 className="font-display text-xl font-700 text-primary">Orders</h1>

      <DevicePushCard />



      <Section
        title="Pending"
        icon={<Bell className="size-5 text-highlight" />}
        count={pending.length}
        empty="No pending orders right now."
        orders={pending}
        prominent
        acceptingId={acceptingId}
        onAccept={(o) => acceptMutation.mutate(o)}
      />

      <Section
        title="Preparing"
        icon={<ChefHat className="size-5 text-primary" />}
        count={preparing.length}
        empty="Nothing in preparation."
        orders={preparing}
        acceptingId={acceptingId}
        onAccept={(o) => acceptMutation.mutate(o)}
      />

      <Section
        title="Ready for pickup"
        icon={<PackageCheck className="size-5 text-primary" />}
        count={ready.length}
        empty="No orders waiting for pickup."
        orders={ready}
        acceptingId={acceptingId}
        onAccept={(o) => acceptMutation.mutate(o)}
      />

      <section className="rounded-2xl border border-border bg-muted/40 p-4">
        <h2 className="text-sm font-700 tracking-wide uppercase">Completed orders</h2>
        <p className="mt-1 text-sm text-muted-foreground">View completed orders for review.</p>
        <Button asChild variant="outline" className="mt-3 h-11 gap-1.5 rounded-full bg-card">
          <Link to="/admin/completed">
            View completed orders <ChevronRight className="size-4" />
          </Link>
        </Button>
      </section>
    </div>
  );
}
