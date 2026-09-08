import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { FALLBACK_REFETCH_MS, useRealtimeOrders } from "@/lib/use-realtime-orders";
import { ChevronLeft } from "lucide-react";
import { getMyOrders, type MyOrder } from "@/lib/account.functions";
import { StoreShell } from "@/components/store/StoreShell";
import { OrderSummary, OrderStatusBadge } from "@/components/store/OrderSummary";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatOrderNo, formatPeso } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/orders")({
  validateSearch: (search: Record<string, unknown>) => ({
    order: typeof search["order"] === "string" ? search["order"] : "",
  }),
  head: () => ({
    meta: [
      { title: "Order History | De Silva Mini Mart" },
      {
        name: "description",
        content: "View your previous and current De Silva Mini Mart pickup orders.",
      },
      { property: "og:title", content: "Order History | De Silva Mini Mart" },
      { property: "og:description", content: "View your previous and current orders." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: OrderHistory,
});

function OrderCard({ order }: { order: MyOrder }) {
  const navigate = Route.useNavigate();
  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <li className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-display text-base font-700">{formatOrderNo(order.display_no, order.order_number)}</span>
        <span className="ml-auto">
          <OrderStatusBadge status={order.status} />
        </span>
      </div>
      <dl className="mt-3 space-y-1 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Date</dt>
          <dd>{formatDateTime(order.created_at)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Items</dt>
          <dd>
            {itemCount} item{itemCount === 1 ? "" : "s"}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Total</dt>
          <dd className="font-display font-700">{formatPeso(order.total_cents)}</dd>
        </div>
      </dl>
      <Button
        className="mt-4 w-full rounded-full"
        onClick={() =>
          navigate({
            search: (prev: { order: string }) => ({ ...prev, order: order.order_number }),
          })
        }
      >
        View Order
      </Button>
    </li>
  );
}

function OrderHistory() {
  const { order: selectedNumber } = Route.useSearch();
  const navigate = Route.useNavigate();
  useRealtimeOrders();
  const { data, isLoading } = useQuery({
    queryKey: ["my-orders"],
    queryFn: () => getMyOrders(),
    refetchInterval: FALLBACK_REFETCH_MS,
  });
  const orders = data?.orders ?? [];
  const selected = orders.find((o) => o.order_number === selectedNumber) ?? null;

  return (
    <StoreShell>
      <div className="mx-auto max-w-3xl px-4 py-10">
        {selected ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              className="gap-1 rounded-full"
              onClick={() => navigate({ search: { order: "" } })}
            >
              <ChevronLeft className="size-4" /> Back to Order History
            </Button>
            <div className="mt-4">
              <OrderSummary order={selected} />
            </div>
          </>
        ) : (
          <>
            <h1 className="font-display text-3xl font-700 text-primary">Order History</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              View your previous and current orders.
            </p>

            {isLoading ? (
              <p className="mt-8 text-sm text-muted-foreground">Loading your orders…</p>
            ) : orders.length === 0 ? (
              <div className="mt-8 rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
                <p className="font-display text-lg font-700">No orders yet</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  Your completed and previous orders will appear here.
                </p>
                <Button asChild className="mt-5 rounded-full">
                  <Link to="/shop" search={{ q: "", category: "", sort: "name" }}>
                    Start Shopping
                  </Link>
                </Button>
              </div>
            ) : (
              <ul className="mt-8 space-y-4">
                {orders.map((order) => (
                  <OrderCard key={order.order_number} order={order} />
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </StoreShell>
  );
}
