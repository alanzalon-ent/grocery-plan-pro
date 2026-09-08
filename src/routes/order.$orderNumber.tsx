import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Copy } from "lucide-react";
import { toast } from "sonner";
import { getOrderByToken } from "@/lib/storefront.functions";
import { StoreShell } from "@/components/store/StoreShell";
import { OrderSummary } from "@/components/store/OrderSummary";
import { Button } from "@/components/ui/button";
import { formatOrderNo } from "@/lib/format";

export const Route = createFileRoute("/order/$orderNumber")({
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search["token"] === "string" ? search["token"] : "",
  }),
  head: ({ params }) => ({
    meta: [
      { title: `Order ${params.orderNumber} | De Silva Mini Mart` },
      {
        name: "description",
        content: "Track the status of your De Silva Mini Mart pickup order.",
      },
      { property: "og:title", content: "Your pickup order | De Silva Mini Mart" },
      { property: "og:description", content: "Track the status of your pickup order." },
    ],
  }),
  component: OrderPage,
});

function OrderPage() {
  const { orderNumber } = Route.useParams();
  const { token } = Route.useSearch();

  const { data, isLoading } = useQuery({
    queryKey: ["order", orderNumber, token],
    queryFn: () => getOrderByToken({ data: { orderNumber, token } }),
    enabled: token.length > 16,
    refetchInterval: 30_000,
  });

  const order = data?.order ?? null;
  const trackingUrl =
    typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}?token=${token}` : "";

  return (
    <StoreShell>
      <div className="mx-auto max-w-3xl px-4 py-12">
        {!token ? (
          <div className="rounded-2xl border border-border bg-card p-10 text-center">
            <h1 className="text-2xl font-700">This link is missing its access code</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Sign in to view this order in your order history.
            </p>
            <Button asChild className="mt-6 rounded-full">
              <Link to="/orders" search={{ order: "" }}>Order history</Link>
            </Button>
          </div>
        ) : isLoading ? (
          <p className="text-sm text-muted-foreground">Loading your order…</p>
        ) : !order ? (
          <div className="rounded-2xl border border-border bg-card p-10 text-center">
            <h1 className="text-2xl font-700">Order not found</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              This tracking link is invalid or has expired.
            </p>
            <Button asChild className="mt-6 rounded-full">
              <Link to="/orders" search={{ order: "" }}>Order history</Link>
            </Button>
          </div>
        ) : (
          <>
            <div className="rounded-2xl border border-leaf/40 bg-accent/60 p-6 text-center">
              <CheckCircle2 className="mx-auto size-10 text-leaf" />
              <h1 className="mt-3 text-2xl font-700 text-primary">
                Order {formatOrderNo(order.display_no, order.order_number)} is reserved
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Save this link to check your status. Show your order number at the counter to collect
                and pay.
              </p>
              <Button
                variant="outline"
                className="mt-4 gap-2 rounded-full"
                onClick={() => {
                  void navigator.clipboard.writeText(trackingUrl);
                  toast.success("Tracking link copied");
                }}
              >
                <Copy className="size-4" /> Copy tracking link
              </Button>
            </div>

            <div className="mt-8">
              <OrderSummary order={order} />
            </div>

            <div className="mt-8 text-center">
              <Button asChild variant="link">
                <Link to="/shop" search={{ q: "", category: "", sort: "name" }}>
                  Continue shopping
                </Link>
              </Button>
            </div>
          </>
        )}
      </div>
    </StoreShell>
  );
}
