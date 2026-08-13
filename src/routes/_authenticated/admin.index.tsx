import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { getDashboard } from "@/lib/admin.functions";
import { formatDateTime, formatPeso } from "@/lib/format";
import { OrderStatusBadge } from "@/components/store/OrderSummary";

export const Route = createFileRoute("/_authenticated/admin/")({
  component: AdminDashboard,
});

function AdminDashboard() {
  const { data, isLoading } = useQuery({ queryKey: ["admin-dashboard"], queryFn: () => getDashboard() });

  if (isLoading || !data) return <p className="text-sm text-muted-foreground">Loading dashboard…</p>;

  const cards = [
    { label: "Pending", value: data.stats.pending },
    { label: "Confirmed", value: data.stats.confirmed },
    { label: "Preparing", value: data.stats.preparing },
    { label: "Ready for pickup", value: data.stats.ready },
    { label: "Completed", value: data.stats.completed },
    { label: "Products", value: data.stats.totalProducts },
    { label: "Low stock", value: data.stats.lowStock },
    { label: "Cancelled", value: data.stats.cancelled },
  ];

  return (
    <div>
      <h1 className="text-2xl font-700 text-primary">Dashboard</h1>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="rounded-2xl border border-border bg-card p-5">
            <p className="text-xs tracking-wide text-muted-foreground uppercase">{card.label}</p>
            <p className="mt-1 font-display text-3xl font-700">{card.value}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg">Recent orders</h2>
          <Link to="/admin/orders" className="text-sm text-primary underline underline-offset-4">
            View all
          </Link>
        </div>
        <ul className="mt-4 divide-y divide-border">
          {data.recentOrders.map((order: any) => (
            <li key={order.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <span className="font-medium">{order.order_number}</span>
              <span className="text-muted-foreground">{order.customer_name}</span>
              <span className="ml-auto">{formatPeso(order.total_cents)}</span>
              <OrderStatusBadge status={order.status} />
              <span className="w-full text-xs text-muted-foreground sm:w-auto">
                {formatDateTime(order.created_at)}
              </span>
            </li>
          ))}
          {data.recentOrders.length === 0 && (
            <li className="py-6 text-sm text-muted-foreground">No orders yet.</li>
          )}
        </ul>
      </div>
    </div>
  );
}
