import type { PublicOrder } from "@/lib/storefront.functions";
import { formatDateTime, formatOrderNo, formatPeso, STATUS_LABELS } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { STATUS_MESSAGES } from "@/lib/notifications";

const FLOW = ["pending", "confirmed", "preparing", "ready", "completed"] as const;

export function OrderStatusBadge({ status }: { status: string }) {
  const tone =
    status === "cancelled"
      ? "bg-destructive/10 text-destructive"
      : status === "completed"
        ? "bg-leaf/20 text-leaf-foreground"
        : status === "ready"
          ? "bg-highlight/20 text-highlight"
          : "bg-secondary text-secondary-foreground";
  return <Badge className={`${tone} border-0`}>{STATUS_LABELS[status] ?? status}</Badge>;
}

export function OrderSummary({ order }: { order: PublicOrder }) {
  const currentIndex = FLOW.indexOf(order.status as (typeof FLOW)[number]);

  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-700">{formatOrderNo(order.display_no, order.order_number)}</h2>
          <p className="text-xs text-muted-foreground">Placed {formatDateTime(order.created_at)}</p>
        </div>
        <OrderStatusBadge status={order.status} />
      </div>

      <p className="mt-4 rounded-xl bg-accent/60 px-3 py-2 text-sm text-foreground">
        {STATUS_MESSAGES[order.status] ?? STATUS_LABELS[order.status]}
      </p>

      {order.status !== "cancelled" && (
        <ol className="mt-6 grid grid-cols-5 gap-1 text-center text-[11px]">
          {FLOW.map((step, index) => (
            <li key={step} className="flex flex-col items-center gap-1.5">
              <span
                className={`h-1.5 w-full rounded-full ${index <= currentIndex ? "bg-leaf" : "bg-border"}`}
              />
              <span className={index <= currentIndex ? "text-foreground" : "text-muted-foreground"}>
                {STATUS_LABELS[step]}
              </span>
            </li>
          ))}
        </ol>
      )}

      <dl className="mt-6 space-y-1 text-sm">
        <div className="flex gap-2">
          <dt className="text-muted-foreground">Customer:</dt>
          <dd>{order.customer_name}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-muted-foreground">Fulfillment:</dt>
          <dd className="capitalize">{order.fulfillment_method.replace("_", " ")}</dd>
        </div>
        {order.notes && (
          <div className="flex gap-2">
            <dt className="text-muted-foreground">Notes:</dt>
            <dd>{order.notes}</dd>
          </div>
        )}
      </dl>

      <ul className="mt-5 divide-y divide-border border-t border-border">
        {order.items.map((item, index) => (
          <li key={`${item.product_name}-${index}`} className="flex justify-between gap-3 py-2.5 text-sm">
            <span>
              {item.product_name}
              <span className="text-muted-foreground">
                {" "}
                × {item.quantity} {item.unit ?? ""}
              </span>
            </span>
            <span>{formatPeso(item.line_total_cents)}</span>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex justify-between border-t border-border pt-3 font-display text-lg font-700">
        <span>Total</span>
        <span>{formatPeso(order.total_cents)}</span>
      </div>
    </div>
  );
}
