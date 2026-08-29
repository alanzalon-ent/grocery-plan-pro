import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Clock, Mail, Phone, Store } from "lucide-react";
import { storefrontQuery } from "@/lib/storefront-query";
import { StoreShell, StoreLogo } from "@/components/store/StoreShell";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "Visit De Silva Mini Mart | Store Pickup Details" },
      {
        name: "description",
        content:
          "Find out how store pickup works at De Silva Mini Mart, plus contact details and what to bring when collecting your order.",
      },
      { property: "og:title", content: "Visit De Silva Mini Mart" },
      { property: "og:description", content: "Pickup details, contact info, and how ordering works." },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(storefrontQuery),
  component: About,
});

function About() {
  const { data } = useSuspenseQuery(storefrontQuery);
  const settings = data.settings;

  return (
    <StoreShell
      storeName={settings?.store_name}
      phone={settings?.phone}
      email={settings?.email}
      pickupInstructions={settings?.pickup_instructions}
    >
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="flex flex-col items-center text-center">
          <StoreLogo className="h-28 w-28" />
          <h1 className="mt-4 text-3xl font-700 text-primary">
            {settings?.store_name ?? "De Silva Mini Mart"}
          </h1>
          <p className="mt-3 max-w-xl text-muted-foreground">
            {settings?.description ??
              "A neighbourhood mini mart stocking the daily essentials your household runs on — rice, canned goods, snacks, beverages, household and personal care."}
          </p>
        </div>

        <div className="mt-12 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-6">
            <Store className="size-5 text-leaf" />
            <h2 className="mt-3 text-lg">Store pickup</h2>
            <p className="mt-2 text-sm whitespace-pre-line text-muted-foreground">
              {settings?.pickup_instructions ??
                "Bring your order number to the counter to collect and pay. We hold reserved orders for the rest of the business day."}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-6">
            <Clock className="size-5 text-leaf" />
            <h2 className="mt-3 text-lg">Preparation time</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Most baskets are ready within the hour. You can follow your order status any time from your
              tracking link or the track order page.
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-6">
            <Phone className="size-5 text-leaf" />
            <h2 className="mt-3 text-lg">Call us</h2>
            <p className="mt-2 text-sm text-muted-foreground">{settings?.phone ?? "Contact number coming soon."}</p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-6">
            <Mail className="size-5 text-leaf" />
            <h2 className="mt-3 text-lg">Email us</h2>
            <p className="mt-2 text-sm text-muted-foreground">{settings?.email ?? "Email address coming soon."}</p>
          </div>
        </div>

        <div className="mt-12 flex flex-wrap justify-center gap-3">
          <Button asChild size="lg" className="rounded-full">
            <Link to="/shop" search={{ q: "", category: "", sort: "name" }}>
              Start shopping
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="rounded-full">
            <Link to="/orders" search={{ order: "" }}>Order history</Link>
          </Button>
        </div>
      </div>
    </StoreShell>
  );
}
