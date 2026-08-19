import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { cancelOrder, getOrderDetail, listOrders, setOrderStatus } from "@/lib/admin.functions";
import { formatDateTime, formatPeso, STATUS_LABELS } from "@/lib/format";
import { OrderStatusBadge } from "@/components/store/OrderSummary";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ReceiptPreview } from "@/components/store/ReceiptPreview";
import { usePrinterSettings, printOrderById } from "@/lib/use-printer";
import { buildOrderReceipt } from "@/lib/receipt";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const NEXT_STATUS: Record<string, "confirmed" | "preparing" | "ready" | "completed" | null> = {
  pending: "confirmed",
  confirmed: "preparing",
  preparing: "ready",
  ready: "completed",
  completed: null,
  cancelled: null,
};

export const Route = createFileRoute("/_authenticated/admin/orders")({
  component: AdminOrders,
});

function AdminOrders() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = React.useState("all");
  const [term, setTerm] = React.useState("");
  const [openId, setOpenId] = React.useState<string | null>(null);

  const { data, isLoading } = useQuery({ queryKey: ["admin-orders"], queryFn: () => listOrders() });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-order", openId] });
    void queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
  };

  const advance = useMutation({
    mutationFn: (vars: { id: string; status: "confirmed" | "preparing" | "ready" | "completed" }) =>
      setOrderStatus({ data: vars }),
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Order status updated");
      invalidate();
    },
    onError: () => toast.error("Could not update the order."),
  });

  const cancel = useMutation({
    mutationFn: (id: string) => cancelOrder({ data: { id } }),
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Order cancelled and stock restored");
      invalidate();
    },
    onError: () => toast.error("Could not cancel the order."),
  });

  const orders = (data?.orders ?? []).filter((order: any) => {
    if (filter !== "all" && order.status !== filter) return false;
    const q = term.trim().toLowerCase();
    if (!q) return true;
    return `${order.order_number} ${order.customer_name} ${order.mobile}`.toLowerCase().includes(q);
  });

  return (
    <div>
      <h1 className="text-2xl font-700 text-primary">Orders</h1>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <Input
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Search order number, name or mobile"
          className="sm:max-w-sm"
        />
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="sm:w-48" aria-label="Filter by status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <p className="mt-6 text-sm text-muted-foreground">Loading orders…</p>
      ) : (
        <div className="mt-5 overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-left">
              <tr>
                <th className="px-4 py-3 font-medium">Order</th>
                <th className="px-4 py-3 font-medium">Customer</th>
                <th className="px-4 py-3 font-medium">Placed</th>
                <th className="px-4 py-3 font-medium">Total</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {orders.map((order: any) => {
                const next = NEXT_STATUS[order.status];
                return (
                  <tr key={order.id}>
                    <td className="px-4 py-3 font-medium">{order.order_number}</td>
                    <td className="px-4 py-3">
                      {order.customer_name}
                      <span className="block text-xs text-muted-foreground">{order.mobile}</span>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatDateTime(order.created_at)}
                    </td>
                    <td className="px-4 py-3">{formatPeso(order.total_cents)}</td>
                    <td className="px-4 py-3">
                      <OrderStatusBadge status={order.status} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="outline" onClick={() => setOpenId(order.id)}>
                          View
                        </Button>
                        {next && (
                          <Button
                            size="sm"
                            disabled={advance.isPending}
                            onClick={() => advance.mutate({ id: order.id, status: next })}
                          >
                            Mark {STATUS_LABELS[next]}
                          </Button>
                        )}
                        {order.status !== "completed" && order.status !== "cancelled" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-destructive"
                            disabled={cancel.isPending}
                            onClick={() => cancel.mutate(order.id)}
                          >
                            Cancel
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {orders.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    No orders match this view.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <OrderDetailDialog id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}

function OrderDetailDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data } = useQuery({
    queryKey: ["admin-order", id],
    queryFn: () => getOrderDetail({ data: { id: id! } }),
    enabled: Boolean(id),
  });
  const { settings } = usePrinterSettings();
  const [preview, setPreview] = React.useState(false);
  const [printing, setPrinting] = React.useState(false);

  const order = data?.order;
  const isDone = order ? ["completed", "cancelled"].includes(order.status) : false;

  const doPrint = async () => {
    if (!id) return;
    setPrinting(true);
    const result = await printOrderById(id, settings, { logKey: `manual:${id}` });
    setPrinting(false);
    if (result.ok) {
      toast.success("Receipt sent to the printer");
      return;
    }
    toast.error("Printing failed. The order is unchanged.", {
      description: result.error,
      action: { label: "Retry print", onClick: () => void doPrint() },
    });
  };

  return (
    <Dialog open={Boolean(id)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{order?.order_number ?? "Order"}</DialogTitle>
          <DialogDescription>Full order details and status history.</DialogDescription>
        </DialogHeader>
        {!order ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="space-y-5 text-sm">
            <div className="space-y-1">
              <p>
                <span className="text-muted-foreground">Customer: </span>
                {order.customer_name}
              </p>
              <p>
                <span className="text-muted-foreground">Mobile: </span>
                {order.mobile}
              </p>
              {order.email && (
                <p>
                  <span className="text-muted-foreground">Email: </span>
                  {order.email}
                </p>
              )}
              {order.notes && (
                <p>
                  <span className="text-muted-foreground">Notes: </span>
                  {order.notes}
                </p>
              )}
              <p>
                <span className="text-muted-foreground">Placed: </span>
                {formatDateTime(order.created_at)}
              </p>
            </div>

            <ul className="divide-y divide-border border-y border-border">
              {(data?.items ?? []).map((item: any, index: number) => (
                <li key={index} className="flex justify-between gap-3 py-2">
                  <span>
                    {item.product_name} × {item.quantity}
                  </span>
                  <span>{formatPeso(item.line_total_cents)}</span>
                </li>
              ))}
            </ul>
            <div className="flex justify-between font-display text-lg font-700">
              <span>Total</span>
              <span>{formatPeso(order.total_cents)}</span>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button size="sm" className="rounded-full" disabled={printing} onClick={doPrint}>
                {isDone ? "Reprint" : "Print order"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="rounded-full"
                onClick={() => setPreview((v) => !v)}
              >
                {preview ? "Hide preview" : "Print preview"}
              </Button>
            </div>
            {preview && (
              <ReceiptPreview
                text={buildOrderReceipt(order as any, (data?.items ?? []) as any, settings)}
                paper={settings.paper}
              />
            )}

            <div>
              <h3 className="text-sm font-medium">Status history</h3>
              <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                {(data?.history ?? []).map((entry: any, index: number) => (
                  <li key={index}>
                    {formatDateTime(entry.created_at)} — {STATUS_LABELS[entry.status] ?? entry.status}
                    {entry.note ? ` (${entry.note})` : ""}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
