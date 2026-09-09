import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Clock, Printer } from "lucide-react";
import { cancelOrder, getOrderDetail, setOrderStatus } from "@/lib/admin.functions";
import { useStaffRole } from "./admin";
import { formatDateTime, formatOrderNo, formatPeso, STATUS_LABELS } from "@/lib/format";
import { OrderStatusBadge } from "@/components/store/OrderSummary";
import { ReceiptPreview } from "@/components/store/ReceiptPreview";
import { buildOrderReceipt } from "@/lib/receipt";
import { loadPrintLog } from "@/lib/printer";
import { printOrderById, usePrinterSettings } from "@/lib/use-printer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_authenticated/admin/order/$id")({
  head: () => ({
    meta: [
      { title: "Order Details | De Silva Mini Mart Admin" },
      { name: "description", content: "Process a single De Silva Mini Mart order." },
      { property: "og:title", content: "Order Details | De Silva Mini Mart Admin" },
      { property: "og:description", content: "Internal order processing screen." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminOrderDetail,
});

/** Existing workflow only — no new statuses. */
const NEXT: Record<string, { next: "preparing" | "ready" | "completed"; label: string } | undefined> = {
  pending: { next: "preparing", label: "Accept order" },
  // Legacy records saved as "confirmed" are treated exactly like "preparing".
  confirmed: { next: "ready", label: "Mark ready" },
  preparing: { next: "ready", label: "Mark ready" },
  ready: { next: "completed", label: "Complete order" },
};

function AdminOrderDetail() {
  const { isAdmin } = useStaffRole();
  const { id } = Route.useParams();
  const queryClient = useQueryClient();
  const { settings } = usePrinterSettings();
  const [preview, setPreview] = React.useState(false);
  const [printing, setPrinting] = React.useState(false);
  const [printedTick, setPrintedTick] = React.useState(0);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-order", id],
    queryFn: () => getOrderDetail({ data: { id } }),
  });

  const order = data?.order as
    | {
        id: string;
        order_number: string;
        display_no: number | null;
        customer_name: string;
        mobile: string | null;
        email: string | null;
        notes: string | null;
        status: string;
        pricing_mode: string | null;
        store_name_snapshot: string | null;
        subtotal_cents: number;
        total_cents: number;
        created_at: string;
      }
    | null
    | undefined;

  const alreadyPrinted = React.useMemo(() => {
    void printedTick;
    const log = loadPrintLog();
    return Boolean(log[`auto:${id}`] || log[`manual:${id}`]);
  }, [id, printedTick]);

  const step = order ? NEXT[order.status] : undefined;

  const advance = useMutation({
    mutationFn: () => setOrderStatus({ data: { id, status: step!.next } }),
    onSuccess: (res) => {
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Order updated");
      void queryClient.invalidateQueries({ queryKey: ["admin-order", id] });
      void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["my-orders"] });
    },
    onError: () => toast.error("Could not update the order."),
  });

  const cancel = useMutation({
    mutationFn: () => cancelOrder({ data: { id, note: "Cancelled by store admin" } }),
    onSuccess: (res: { ok: boolean; error?: string }) => {
      if (!res.ok) {
        toast.error(res.error ?? "Could not cancel the order.");
        return;
      }
      toast.success("Order cancelled. Stock has been returned.");
      void queryClient.invalidateQueries({ queryKey: ["admin-order", id] });
      void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    },
    onError: () => toast.error("Could not cancel the order."),
  });

  const doPrint = async () => {
    setPrinting(true);
    const result = await printOrderById(id, settings, { logKey: `manual:${id}` });
    setPrinting(false);
    setPrintedTick((v) => v + 1);
    if (result.ok) {
      toast.success("Receipt sent to the printer");
      return;
    }
    toast.error("Printer is offline. The order is unchanged.", {
      description: result.error,
      action: { label: "Retry print", onClick: () => void doPrint() },
    });
  };

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading order…</p>;
  if (!order) {
    return (
      <div className="rounded-2xl border border-dashed border-border p-8 text-center">
        <p className="text-sm text-muted-foreground">That order could not be found.</p>
        <Button asChild className="mt-4 rounded-full">
          <Link to="/admin">Back to orders</Link>
        </Button>
      </div>
    );
  }

  const isSakada = (order.pricing_mode ?? "regular").toLowerCase() === "sakada";
  const placed = new Date(order.created_at);
  const items = (data?.items ?? []) as Array<{
    product_name: string;
    unit: string | null;
    quantity: number;
    unit_price_cents: number;
    line_total_cents: number;
  }>;

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-12">
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" size="sm" className="gap-1.5 rounded-full px-2">
          <Link to="/admin">
            <ArrowLeft className="size-4" /> Orders
          </Link>
        </Button>
        <h1 className="font-display text-lg font-700 text-primary">Order details</h1>
        <Button
          className="ml-auto h-11 gap-2 rounded-full px-5 text-base"
          disabled={printing}
          onClick={doPrint}
        >
          <Printer className="size-4" /> {alreadyPrinted ? "Reprint" : "Print"}
        </Button>
      </div>

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-display text-xl font-700">{formatOrderNo(order.display_no, order.order_number)}</p>
            {order.store_name_snapshot && (
              <p className="truncate text-sm font-medium">{order.store_name_snapshot}</p>
            )}
            <p className="truncate text-sm text-muted-foreground">{order.customer_name}</p>
            {order.mobile && (
              <p className="truncate text-xs text-muted-foreground">{order.mobile}</p>
            )}
          </div>
          <div className="text-right">
            <Badge
              className={
                isSakada
                  ? "bg-highlight text-highlight-foreground"
                  : "bg-secondary text-secondary-foreground"
              }
            >
              {isSakada ? "SAKADA" : "REGULAR"}
            </Badge>
            <div className="mt-2">
              <OrderStatusBadge status={order.status} />
            </div>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Clock className="size-3.5" />
            {placed.toLocaleDateString("en-PH", { dateStyle: "medium" })}
          </span>
          <span>{placed.toLocaleTimeString("en-PH", { timeStyle: "short" })}</span>
        </div>
        {order.notes && (
          <p className="mt-3 rounded-xl bg-muted/60 p-3 text-sm">
            <span className="text-muted-foreground">Notes: </span>
            {order.notes}
          </p>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <h2 className="border-b border-border bg-muted/50 px-4 py-2.5 text-xs font-700 tracking-wide uppercase">
          Order items
        </h2>
        <ul className="divide-y divide-border">
          {items.map((item, index) => (
            <li key={index} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{item.product_name}</p>
                <p className="text-xs text-muted-foreground">
                  {item.quantity}
                  {item.unit ? ` ${item.unit}` : ""} × {formatPeso(item.unit_price_cents)}
                </p>
              </div>
              <span className="shrink-0 font-medium">{formatPeso(item.line_total_cents)}</span>
            </li>
          ))}
          {items.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-muted-foreground">No items.</li>
          )}
        </ul>
        <div className="flex items-center justify-between border-t border-border px-4 py-3 font-display text-lg font-700">
          <span>Total</span>
          <span className="text-primary">{formatPeso(order.total_cents)}</span>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <p className="text-xs font-700 tracking-wide text-muted-foreground uppercase">
          Order actions
        </p>
        {step ? (
          <Button
            className="h-12 w-full rounded-full text-base"
            disabled={advance.isPending || cancel.isPending}
            onClick={() => {
              if (advance.isPending) return;
              advance.mutate();
            }}
          >
            {step.label}
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">
            This order is {STATUS_LABELS[order.status] ?? order.status} — no further action.
          </p>
        )}
        {step && isAdmin && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="outline"
                className="h-11 w-full rounded-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                disabled={cancel.isPending}
              >
                Cancel order
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Cancel this order?</AlertDialogTitle>
                <AlertDialogDescription>
                  Order {formatOrderNo(order.display_no, order.order_number)} will be cancelled and any tracked stock returned to
                  the shelves. This cannot be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Keep order</AlertDialogCancel>
                <AlertDialogAction onClick={() => { if (!cancel.isPending) cancel.mutate(); }}>
                  Yes, cancel order
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
        <Button
          variant="outline"
          className="h-11 w-full rounded-full"
          onClick={() => setPreview((v) => !v)}
        >
          {preview ? "Hide print preview" : "Print preview"}
        </Button>
        {preview && (
          <ReceiptPreview
            text={buildOrderReceipt(order as any, items as any, settings)}
            paper={settings.paper}
          />
        )}
      </section>

      <section>
        <h2 className="text-sm font-medium">Status history</h2>
        <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
          {(data?.history ?? []).map((entry: any, index: number) => (
            <li key={index}>
              {formatDateTime(entry.created_at)} — {STATUS_LABELS[entry.status] ?? entry.status}
              {entry.note ? ` (${entry.note})` : ""}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
