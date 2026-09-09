import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Printer } from "lucide-react";
import { listOrders } from "@/lib/admin.functions";
import { formatDateTime, formatOrderNo, formatPeso } from "@/lib/format";
import { printOrderById, usePrinterSettings } from "@/lib/use-printer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminOnly } from "./admin";

export const Route = createFileRoute("/_authenticated/admin/completed")({
  head: () => ({
    meta: [
      { title: "Completed Orders | De Silva Mini Mart Admin" },
      { name: "description", content: "Review completed De Silva Mini Mart orders." },
      { property: "og:title", content: "Completed Orders | De Silva Mini Mart Admin" },
      { property: "og:description", content: "Read-only review of completed orders." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <AdminOnly>
      <CompletedOrders />
    </AdminOnly>
  ),
});

type OrderRow = {
  id: string;
  order_number: string;
  display_no: number | null;
  customer_name: string;
  mobile: string | null;
  total_cents: number;
  status: string;
  pricing_mode: string | null;
  store_name_snapshot: string | null;
  created_at: string;
};

function CompletedOrders() {
  const [term, setTerm] = React.useState("");
  const { settings } = usePrinterSettings();
  const [printingId, setPrintingId] = React.useState<string | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ["admin-orders"], queryFn: () => listOrders() });

  const reprint = async (id: string) => {
    setPrintingId(id);
    const result = await printOrderById(id, settings, { logKey: `manual:${id}` });
    setPrintingId(null);
    if (result.ok) {
      toast.success("Receipt sent to the printer");
      return;
    }
    toast.error("Printer is offline. The order is unchanged.", {
      description: result.error,
      action: { label: "Retry print", onClick: () => void reprint(id) },
    });
  };

  const q = term.trim().toLowerCase();
  const orders = ((data?.orders ?? []) as OrderRow[])
    .filter((o) => o.status === "completed" || o.status === "cancelled")
    .filter((o) =>
      q
        ? `${formatOrderNo(o.display_no, o.order_number)} ${o.store_name_snapshot ?? ""} ${o.customer_name}`
            .toLowerCase()
            .includes(q)
        : true,
    );

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-12">
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="sm" className="gap-1.5 rounded-full px-2">
          <Link to="/admin">
            <ArrowLeft className="size-4" /> Orders
          </Link>
        </Button>
        <h1 className="font-display text-lg font-700 text-primary">Completed orders</h1>
      </div>

      <Input
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        placeholder="Search order number, store or customer"
        className="h-11"
      />

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading orders…</p>
      ) : orders.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          No completed orders to review.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {orders.map((o) => (
            <li key={o.id} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-display font-700">{formatOrderNo(o.display_no, o.order_number)}</p>
                  <p className="truncate text-sm">{o.store_name_snapshot ?? o.customer_name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {formatDateTime(o.created_at)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-display text-base font-700 text-primary">
                    {formatPeso(o.total_cents)}
                  </p>
                  <Badge variant="outline" className="mt-1 text-[10px]">
                    {(o.pricing_mode ?? "regular").toLowerCase() === "sakada"
                      ? "SAKADA"
                      : "REGULAR"}
                  </Badge>
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <Button asChild size="sm" variant="outline" className="h-10 flex-1 rounded-full">
                  <Link to="/admin/order/$id" params={{ id: o.id }}>
                    View details
                  </Link>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-10 gap-1.5 rounded-full"
                  disabled={printingId === o.id}
                  onClick={() => void reprint(o.id)}
                >
                  <Printer className="size-4" /> Reprint
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
