import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Clock, Package, ShoppingBag } from "lucide-react";
import { listOrders, setOrderStatus } from "@/lib/admin.functions";
import { formatDateTime, formatPeso } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/admin/")({
  component: AdminDashboard,
});

type OrderRow = {
  id: string;
  order_number: string;
  customer_name: string;
  mobile: string | null;
  total_cents: number;
  status: string;
  created_at: string;
  notes?: string | null;
  pricing_mode?: string | null;
};

/** Merchant workflow: pending -> confirmed(accept) -> preparing -> ready -> completed. */
const NEXT: Record<string, { next: string; label: string } | undefined> = {
  pending: { next: "confirmed", label: "Accept order" },
  confirmed: { next: "preparing", label: "Start preparing" },
  preparing: { next: "ready", label: "Order finished · mark ready" },
  ready: { next: "completed", label: "Picked up · complete" },
};

const FLOW = ["pending", "confirmed", "preparing", "ready", "completed"] as const;
const FLOW_LABEL: Record<string, string> = {
  pending: "Pending",
  confirmed: "Accepted",
  preparing: "Preparing",
  ready: "Ready",
  completed: "Completed",
};

function FlowStrip({ status }: { status: string }) {
  const index = FLOW.indexOf(status as (typeof FLOW)[number]);
  return (
    <div className="flex items-center gap-1 overflow-x-auto text-[10px] font-medium">
      {FLOW.map((s, i) => (
        <span
          key={s}
          className={`shrink-0 rounded-full px-2 py-0.5 ${
            i <= index && index >= 0
              ? "bg-primary/15 text-primary"
              : "bg-secondary text-muted-foreground"
          }`}
        >
          {FLOW_LABEL[s]}
        </span>
      ))}
    </div>
  );
}

function OrderCard({ order, prominent }: { order: OrderRow; prominent?: boolean }) {
  const queryClient = useQueryClient();
  const step = NEXT[order.status];
  const advance = useMutation({
    mutationFn: () => setOrderStatus({ data: { id: order.id, status: step!.next } }),
    onSuccess: (res) => {
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Order updated");
      void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    },
    onError: () => toast.error("Could not update the order."),
  });

  return (
    <div
      className={`rounded-2xl border bg-card p-4 ${
        prominent ? "border-highlight/60 shadow-sm" : "border-border"
      }`}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <p className="truncate font-display text-base font-700">{order.order_number}</p>
          <p className="truncate text-sm">{order.customer_name}</p>
          <p className="truncate text-xs text-muted-foreground">{order.mobile ?? "—"}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-display text-lg font-700 text-primary">
            {formatPeso(order.total_cents)}
          </p>
          <Badge variant="outline" className="mt-1 text-[10px]">
            {(order.pricing_mode ?? "regular").toLowerCase() === "sakada" ? "SAKADA" : "Regular"}
          </Badge>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
        <Clock className="size-3.5" /> {formatDateTime(order.created_at)}
      </div>
      <div className="mt-3">
        <FlowStrip status={order.status} />
      </div>
      <div className="mt-3 flex gap-2">
        {step && (
          <Button
            size="sm"
            className="flex-1 rounded-full"
            disabled={advance.isPending}
            onClick={() => advance.mutate()}
          >
            {step.label}
          </Button>
        )}
        <Button asChild size="sm" variant="outline" className="rounded-full">
          <Link to="/admin/orders">Details</Link>
        </Button>
      </div>
    </div>
  );
}

function AdminDashboard() {
  const { data, isLoading } = useQuery({
    queryKey: ["admin-orders"],
    queryFn: () => listOrders(),
    refetchInterval: 30000,
  });

  if (isLoading || !data) return <p className="text-sm text-muted-foreground">Loading orders…</p>;

  const orders = (data.orders ?? []) as OrderRow[];
  const pending = orders.filter((o) => o.status === "pending");
  const active = orders.filter((o) => ["confirmed", "preparing", "ready"].includes(o.status));

  return (
    <div className="space-y-6">
      <section>
        <div className="flex items-center gap-2">
          <ShoppingBag className="size-5 text-highlight" />
          <h1 className="font-display text-xl font-700">Pending orders</h1>
          <Badge className="ml-auto bg-highlight text-highlight-foreground">{pending.length}</Badge>
        </div>
        {pending.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            No pending orders right now.
          </p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {pending.map((o) => (
              <OrderCard key={o.id} order={o} prominent />
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="flex items-center gap-2">
          <Package className="size-5 text-primary" />
          <h2 className="font-display text-lg font-700">In progress</h2>
          <Badge variant="outline" className="ml-auto">
            {active.length}
          </Badge>
        </div>
        {active.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Nothing in preparation.</p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {active.map((o) => (
              <OrderCard key={o.id} order={o} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
