import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Leaf, Minus, Plus, Trash2 } from "lucide-react";
import { storefrontQuery } from "@/lib/storefront-query";
import { StoreShell } from "@/components/store/StoreShell";
import { Button } from "@/components/ui/button";
import { formatPeso } from "@/lib/format";
import { useCart } from "@/lib/cart";
import { useCartPricing } from "@/lib/use-catalog";
import { ServiceNotice } from "@/components/store/ServiceNotice";

export const Route = createFileRoute("/cart")({
  head: () => ({
    meta: [
      { title: "Your Basket | De Silva Mini Mart" },
      {
        name: "description",
        content: "Review the groceries in your basket before reserving them for store pickup.",
      },
      { property: "og:title", content: "Your Basket | De Silva Mini Mart" },
      { property: "og:description", content: "Review your basket and reserve it for pickup." },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(storefrontQuery),
  component: CartPage,
});

function CartPage() {
  const { data: store } = useSuspenseQuery(storefrontQuery);
  const { lines, setQuantity, remove, subtotalCents, savingsCents, hydrated } = useCart();
  const { store: myStore, sakadaActive } = useCartPricing();

  return (
    <StoreShell
      storeName={store.settings?.store_name}
      phone={store.settings?.phone}
      email={store.settings?.email}
      pickupInstructions={store.settings?.pickup_instructions}
    >
      <div className="mx-auto max-w-4xl px-4 py-10">
        <h1 className="text-3xl font-700 text-primary">Your basket</h1>

        <div className="mt-3">
          <ServiceNotice variant="compact" />
        </div>

        {sakadaActive && myStore && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-highlight/40 bg-highlight/10 px-3 py-2 text-sm">
            <span className="font-medium">{myStore.store_name}</span>
            <span className="rounded-full bg-highlight px-2 py-0.5 text-[10px] font-700 text-highlight-foreground">
              SAKADA ACTIVE
            </span>
            <span className="text-muted-foreground">Wholesale pricing applied to this basket.</span>
          </div>
        )}

        {!hydrated ? (
          <p className="mt-6 text-sm text-muted-foreground">Loading your basket…</p>
        ) : lines.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-border p-14 text-center">
            <p className="font-medium">Your basket is empty.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Add a few essentials and reserve them for pickup.
            </p>
            <Button asChild className="mt-6 rounded-full">
              <Link to="/shop" search={{ q: "", category: "", sort: "name" }}>
                Browse products
              </Link>
            </Button>
          </div>
        ) : (
          <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_20rem]">
            <ul className="space-y-3">
              {lines.map((line) => (
                <li
                  key={line.product_id}
                  className="flex gap-4 rounded-2xl border border-border bg-card p-3"
                >
                  <Link
                    to="/product/$slug"
                    params={{ slug: line.slug }}
                    className="size-20 shrink-0 overflow-hidden rounded-xl bg-secondary"
                  >
                    {line.image_url ? (
                      <img src={line.image_url} alt={line.name} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-secondary-foreground/40">
                        <Leaf className="size-6" />
                      </div>
                    )}
                  </Link>
                  <div className="flex flex-1 flex-col">
                    <Link to="/product/$slug" params={{ slug: line.slug }} className="font-medium">
                      {line.name}
                    </Link>
                    <span className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 text-xs">
                      {line.is_sakada_price ? (
                        <>
                          <span className="text-muted-foreground line-through">
                            {formatPeso(line.regular_price_cents)}
                          </span>
                          <span className="font-display font-700 text-highlight">
                            {formatPeso(line.price_cents)}
                          </span>
                          <span className="text-[11px] text-highlight">
                            Save {formatPeso(line.regular_price_cents - line.price_cents)}
                          </span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">
                          {formatPeso(line.price_cents)} each
                        </span>
                      )}
                    </span>
                    <div className="mt-auto flex items-center gap-2 pt-2">
                      <div className="flex items-center rounded-full border border-border">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 rounded-full"
                          aria-label="Decrease quantity"
                          onClick={() => setQuantity(line.product_id, line.quantity - 1)}
                        >
                          <Minus className="size-3.5" />
                        </Button>
                        <span className="w-8 text-center text-sm">{line.quantity}</span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 rounded-full"
                          aria-label="Increase quantity"
                          disabled={line.quantity >= (line.stock_qty ?? 999)}
                          onClick={() => setQuantity(line.product_id, line.quantity + 1)}
                        >
                          <Plus className="size-3.5" />
                        </Button>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground"
                        aria-label={`Remove ${line.name}`}
                        onClick={() => remove(line.product_id)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                  <span className="font-display font-700">
                    {formatPeso(line.price_cents * line.quantity)}
                  </span>
                </li>
              ))}
            </ul>

            <aside className="h-fit rounded-2xl border border-border bg-card p-5 shadow-sm">
              <h2 className="text-lg">Order summary</h2>
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Subtotal</dt>
                  <dd>{formatPeso(subtotalCents)}</dd>
                </div>
                {savingsCents > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">SAKADA savings</dt>
                    <dd className="text-highlight">-{formatPeso(savingsCents)}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Pickup</dt>
                  <dd className="text-leaf-foreground">Free</dd>
                </div>
                <div className="flex justify-between border-t border-border pt-3 font-display text-lg font-700">
                  <dt>Total</dt>
                  <dd>{formatPeso(subtotalCents)}</dd>
                </div>
              </dl>
              <Button asChild size="lg" className="mt-5 w-full rounded-full">
                <Link to="/checkout">Reserve for pickup</Link>
              </Button>
              <p className="mt-3 text-center text-xs text-muted-foreground">
                Pay at the counter when you collect your order.
              </p>
            </aside>
          </div>
        )}
      </div>
    </StoreShell>
  );
}
