import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { lookupOrder, type PublicOrder } from "@/lib/storefront.functions";
import { StoreShell } from "@/components/store/StoreShell";
import { OrderSummary } from "@/components/store/OrderSummary";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/orders")({
  head: () => ({
    meta: [
      { title: "Track Your Order | De Silva Mini Mart" },
      {
        name: "description",
        content:
          "Check the status of your De Silva Mini Mart pickup order using your order number and mobile number.",
      },
      { property: "og:title", content: "Track Your Order | De Silva Mini Mart" },
      { property: "og:description", content: "Look up your pickup order status in seconds." },
    ],
  }),
  component: TrackOrder,
});

function TrackOrder() {
  const lookup = useServerFn(lookupOrder);
  const [orderNumber, setOrderNumber] = React.useState("");
  const [mobile, setMobile] = React.useState("");
  const [order, setOrder] = React.useState<PublicOrder | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const result = await lookup({
        data: { orderNumber: orderNumber.trim().toUpperCase(), mobile: mobile.replace(/[\s-]/g, "") },
      });
      setOrder(result.order);
      setError(result.error);
    } catch {
      setError("We could not look up that order right now. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <StoreShell>
      <div className="mx-auto max-w-2xl px-4 py-12">
        <h1 className="text-3xl font-700 text-primary">Track your order</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Enter the order number from your confirmation along with the mobile number you used.
        </p>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4 rounded-2xl border border-border bg-card p-6">
          <div>
            <Label htmlFor="orderNumber">Order number</Label>
            <Input
              id="orderNumber"
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value)}
              placeholder="DSM-20260813-0001"
              required
            />
          </div>
          <div>
            <Label htmlFor="mobile">Mobile number</Label>
            <Input
              id="mobile"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="09171234567"
              inputMode="tel"
              required
            />
          </div>
          <Button type="submit" className="w-full rounded-full" disabled={loading}>
            {loading ? "Looking up…" : "Find my order"}
          </Button>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </form>

        {order && (
          <div className="mt-8">
            <OrderSummary order={order} />
          </div>
        )}
      </div>
    </StoreShell>
  );
}
