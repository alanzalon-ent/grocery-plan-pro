import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Bell, ChefHat, PackageCheck, ChevronRight } from "lucide-react";
import { listOrders } from "@/lib/admin.functions";
import { FALLBACK_REFETCH_MS } from "@/lib/use-realtime-orders";
import { formatDateTime, formatOrderNo, formatPeso } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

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

function OrderCard({ order, prominent }: { order: OrderRow; prominent?: boolean | undefined }) {
  const isSakada = (order.pricing_mode ?? "regular").toLowerCase() === "sakada";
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
      <Button asChild className="mt-3 h-11 w-full rounded-full text-base">
        <Link to="/admin/order/$id" params={{ id: order.id }}>
          View details
        </Link>
      </Button>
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
}: {
  title: string;
  icon: React.ReactNode;
  count: number;
  empty: string;
  orders: OrderRow[];
  prominent?: boolean | undefined;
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
            <OrderCard key={o.id} order={o} prominent={prominent} />
          ))}
        </div>
      )}
    </section>
  );
}

function AdminOrdersBoard() {
  const { data, isLoading } = useQuery({
    queryKey: ["admin-orders"],
    queryFn: () => listOrders(),
    refetchInterval: FALLBACK_REFETCH_MS,
  });

  if (isLoading || !data) return <p className="text-sm text-muted-foreground">Loading orders…</p>;

  const orders = (data.orders ?? []) as OrderRow[];
  const pending = orders.filter((o) => o.status === "pending");
  const preparing = orders.filter((o) => o.status === "confirmed" || o.status === "preparing");
  const ready = orders.filter((o) => o.status === "ready");

  return (
    <div className="space-y-7 pb-10">
      <h1 className="font-display text-xl font-700 text-primary">Orders</h1>

      <Section
        title="Pending"
        icon={<Bell className="size-5 text-highlight" />}
        count={pending.length}
        empty="No pending orders right now."
        orders={pending}
        prominent
      />

      <Section
        title="Preparing"
        icon={<ChefHat className="size-5 text-primary" />}
        count={preparing.length}
        empty="Nothing in preparation."
        orders={preparing}
      />

      <Section
        title="Ready for pickup"
        icon={<PackageCheck className="size-5 text-primary" />}
        count={ready.length}
        empty="No orders waiting for pickup."
        orders={ready}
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
