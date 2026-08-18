import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { getMyOrders } from "@/lib/account.functions";
import { StoreShell } from "@/components/store/StoreShell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatDateTime, formatPeso, STATUS_LABELS } from "@/lib/format";
import { STATUS_MESSAGES } from "@/lib/notifications";

export const Route = createFileRoute("/_authenticated/account/orders")({
  head: () => ({
    meta: [
      { title: "My Orders | De Silva Mini Mart" },
      { name: "description", content: "View your De Silva Mini Mart pickup orders and their current status." },
      { property: "og:title", content: "My Orders | De Silva Mini Mart" },
      { property: "og:description", content: "Order history and live pickup status." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MyOrders,
});

function MyOrders() {
  const { data, isLoading } = useQuery({ queryKey: ["my-orders"], queryFn: () => getMyOrders() });
  const orders = data?.orders ?? [];

  return (
    <StoreShell>
      <div className="mx-auto max-w-3xl px-4 py-10">
        <div className="flex items-center gap-3">
          <h1 className="font-display text-3xl font-700 text-primary">My orders</h1>
          <Button asChild variant="ghost" size="sm" className="ml-auto rounded-full">
            <Link to="/account">Profile</Link>
          </Button>
        </div>

        {isLoading ? (
          <p className="mt-8 text-sm text-muted-foreground">Loading your orders…</p>
        ) : orders.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-border bg-card p-8 text-center">
            <p className="text-muted-foreground">You have not placed any pickup orders yet.</p>
            <Button asChild className="mt-5 rounded-full">
              <Link to="/shop" search={{ q: "", category: "", sort: "name" }}>
                Start shopping
              </Link>
            </Button>
          </div>
        ) : (
          <ul className="mt-8 space-y-4">
            {orders.map((order) => (
              <li key={order.order_number} className="rounded-2xl border border-border bg-card p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-display text-lg font-700">{order.order_number}</span>
                  <Badge variant="secondary">{STATUS_LABELS[order.status] ?? order.status}</Badge>
                  <span className="ml-auto text-sm text-muted-foreground">
                    {formatDateTime(order.created_at)}
                  </span>
                </div>
                <p className="mt-3 rounded-xl bg-accent/60 px-3 py-2 text-sm">
                  {STATUS_MESSAGES[order.status] ?? STATUS_LABELS[order.status]}
                </p>
                <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
                  {order.items.map((item, index) => (
                    <li key={`${order.order_number}-${index}`} className="flex justify-between gap-3">
                      <span>
                        {item.product_name} × {item.quantity}
                      </span>
                      <span>{formatPeso(item.line_total_cents)}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex justify-between border-t border-border pt-3 font-display font-700">
                  <span>Total</span>
                  <span>{formatPeso(order.total_cents)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </StoreShell>
  );
}
