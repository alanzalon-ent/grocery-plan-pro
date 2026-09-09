import * as React from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { storefrontQuery } from "@/lib/storefront-query";
import { placeOrder } from "@/lib/storefront.functions";
import { getMyProfile } from "@/lib/account.functions";
import { useSession } from "@/lib/use-session";
import { StoreShell } from "@/components/store/StoreShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatPeso } from "@/lib/format";
import { useCart } from "@/lib/cart";
import { useCartPricing } from "@/lib/use-catalog";
import { ServiceNotice } from "@/components/store/ServiceNotice";

export const Route = createFileRoute("/checkout")({
  head: () => ({
    meta: [
      { title: "Reserve for Pickup | De Silva Mini Mart" },
      {
        name: "description",
        content:
          "Confirm your grocery reservation at De Silva Mini Mart. Sign in to your account and pay in store when you collect.",
      },
      { property: "og:title", content: "Reserve for Pickup | De Silva Mini Mart" },
      { property: "og:description", content: "Signed-in checkout for store pickup orders." },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(storefrontQuery),
  component: Checkout,
});

function Checkout() {
  const { data: store } = useSuspenseQuery(storefrontQuery);
  const { lines, subtotalCents, clear, hydrated } = useCart();
  const { store: myStore, sakadaActive } = useCartPricing();
  const submitOrder = useServerFn(placeOrder);
  const navigate = useNavigate();
  const { user, loading: sessionLoading } = useSession();

  const { data: profileData } = useQuery({
    queryKey: ["my-profile"],
    queryFn: () => getMyProfile(),
    enabled: Boolean(user),
  });

  const [form, setForm] = React.useState({ name: "", mobile: "", email: "", notes: "" });
  const [prefilled, setPrefilled] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [submitting, setSubmitting] = React.useState(false);
  const idempotencyKey = React.useMemo(
    () => (typeof crypto !== "undefined" ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`),
    [],
  );

  React.useEffect(() => {
    const profile = profileData?.profile;
    if (profile && !prefilled) {
      setForm((current) => ({
        ...current,
        name: profile.full_name ?? current.name,
        mobile: profile.mobile ?? current.mobile,
        email: profile.email ?? current.email,
      }));
      setPrefilled(true);
    }
  }, [profileData, prefilled]);

  const validate = () => {
    const next: Record<string, string> = {};
    if (form.name.trim().length < 2) next["name"] = "Please enter your full name.";
    if (!/^(\+?63|0)?9\d{9}$/.test(form.mobile.replace(/[\s-]/g, "")))
      next["mobile"] = "Enter a valid PH mobile number, e.g. 09171234567.";
    if (form.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email))
      next["email"] = "Enter a valid email address or leave it blank.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!validate() || lines.length === 0) return;
    setSubmitting(true);
    try {
      const result = await submitOrder({
        data: {
          customer_name: form.name.trim(),
          mobile: form.mobile.replace(/[\s-]/g, ""),
          email: form.email.trim(),
          notes: form.notes.trim(),
          idempotency_key: idempotencyKey,
          items: lines.map((l) => ({ product_id: l.product_id, quantity: l.quantity })),
        },
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      clear();
      navigate({
        to: "/order/$orderNumber",
        params: { orderNumber: result.order_number },
        search: { token: result.access_token },
      });
    } catch (error) {
      console.error(error);
      toast.error("Something went wrong while reserving your order. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (hydrated && lines.length === 0) {
    return (
      <StoreShell storeName={store.settings?.store_name}>
        <div className="mx-auto max-w-2xl px-4 py-24 text-center">
          <h1 className="text-2xl font-700">Your basket is empty</h1>
          <p className="mt-2 text-muted-foreground">Add items before reserving a pickup order.</p>
          <Button asChild className="mt-6 rounded-full">
            <Link to="/shop" search={{ q: "", category: "", sort: "name" }}>
              Browse products
            </Link>
          </Button>
        </div>
      </StoreShell>
    );
  }

  if (!sessionLoading && !user) {
    return (
      <StoreShell storeName={store.settings?.store_name}>
        <div className="mx-auto max-w-lg px-4 py-20 text-center">
          <h1 className="font-display text-2xl font-700 text-primary">
            Sign in to continue your order.
          </h1>
          <p className="mt-2 text-muted-foreground">
            Sign in with your account password to place this order. Your basket is saved.
          </p>

          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild className="rounded-full">
              <Link to="/login" search={{ redirect: "/checkout", mode: "signin" }}>
                Sign in
              </Link>
            </Button>
            <Button asChild variant="outline" className="rounded-full">
              <Link to="/login" search={{ redirect: "/checkout", mode: "signup" }}>
                Create account
              </Link>
            </Button>
          </div>
          <p className="mt-6 text-sm text-muted-foreground">
            <Link
              to="/shop"
              search={{ q: "", category: "", sort: "name" }}
              className="underline underline-offset-4"
            >
              Keep browsing as a guest
            </Link>
          </p>
        </div>
      </StoreShell>
    );
  }



  return (
    <StoreShell
      storeName={store.settings?.store_name}
      phone={store.settings?.phone}
      email={store.settings?.email}
      pickupInstructions={store.settings?.pickup_instructions}
    >
      <div className="mx-auto max-w-4xl px-4 py-10">
        <h1 className="text-3xl font-700 text-primary">Reserve for store pickup</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          We'll prepare your basket and hold it at the counter under your account.
        </p>

        <div className="mt-3">
          <ServiceNotice variant="compact" />
        </div>

        {myStore && (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm">
            <span className="font-medium">{myStore.store_name}</span>
            {sakadaActive ? (
              <>
                <span className="rounded-full bg-highlight px-2 py-0.5 text-[10px] font-700 text-highlight-foreground">
                  SAKADA ACTIVE
                </span>
                <span className="text-muted-foreground">
                  Wholesale SAKADA pricing is used for this order.
                </span>
              </>
            ) : (
              <span className="text-muted-foreground">
                Regular pricing applies — SAKADA status: {myStore.sakada_status}.
              </span>
            )}
          </div>
        )}

        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_20rem]">
          <form onSubmit={handleSubmit} className="space-y-5 rounded-2xl border border-border bg-card p-6">
            <div>
              <Label htmlFor="name">Full name</Label>
              <Input
                id="name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Juan Dela Cruz"
                autoComplete="name"
                required
              />
              {errors["name"] && <p className="mt-1 text-xs text-destructive">{errors["name"]}</p>}
            </div>
            <div>
              <Label htmlFor="mobile">Mobile number</Label>
              <Input
                id="mobile"
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                placeholder="09171234567"
                inputMode="tel"
                autoComplete="tel"
                required
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Used to look up your order at the counter.
              </p>
              {errors["mobile"] && <p className="mt-1 text-xs text-destructive">{errors["mobile"]}</p>}
            </div>
            <div>
              <Label htmlFor="email">Email (optional)</Label>
              <Input
                id="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="you@example.com"
                autoComplete="email"
              />
              {errors["email"] && <p className="mt-1 text-xs text-destructive">{errors["email"]}</p>}
            </div>
            <div>
              <Label htmlFor="notes">Notes for the store (optional)</Label>
              <Textarea
                id="notes"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="e.g. Picking up around 5 PM"
                rows={3}
              />
            </div>
            <Button type="submit" size="lg" className="w-full rounded-full" disabled={submitting}>
              {submitting ? "Reserving…" : "Place pickup order"}
            </Button>
          </form>

          <aside className="h-fit rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h2 className="text-lg">Your basket</h2>
            <ul className="mt-4 space-y-2 text-sm">
              {lines.map((line) => (
                <li key={line.product_id} className="flex justify-between gap-3">
                  <span className="text-muted-foreground">
                    {line.name} × {line.quantity}
                  </span>
                  <span>{formatPeso(line.price_cents * line.quantity)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex justify-between border-t border-border pt-3 font-display text-lg font-700">
              <span>Total</span>
              <span>{formatPeso(subtotalCents)}</span>
            </div>
            <p className="mt-3 text-xs whitespace-pre-line text-muted-foreground">
              {store.settings?.pickup_instructions ??
                "Bring your order number to the counter to collect and pay."}
            </p>
          </aside>
        </div>
      </div>
    </StoreShell>
  );
}
