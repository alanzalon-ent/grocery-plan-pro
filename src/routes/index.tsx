import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRight, ClipboardCheck, ShoppingBasket, Store } from "lucide-react";
import { storefrontQuery } from "@/lib/storefront-query";
import { StoreShell, StoreLogo } from "@/components/store/StoreShell";
import { ProductCard } from "@/components/store/ProductCard";
import { Button } from "@/components/ui/button";
import { STORE_TAGLINE } from "@/lib/brand";

export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(storefrontQuery),
  head: ({ loaderData }) => {
    const settings = loaderData?.settings;
    return {
      meta: [
        { title: "De Silva Mini Mart | Order Groceries for Store Pickup" },
        {
          name: "description",
          content:
            "Browse fresh groceries and daily essentials at De Silva Mini Mart, reserve your basket online, and pick it up in store. Browse freely, sign in to reserve.",
        },
        { property: "og:title", content: "De Silva Mini Mart | Order Groceries for Store Pickup" },
        {
          property: "og:description",
          content: "Your daily essentials, always here. Reserve online, collect at the counter.",
        },
        { property: "og:url", content: "https://grocery-plan-pro.lovable.app/" },
      ],
      links: [{ rel: "canonical", href: "https://grocery-plan-pro.lovable.app/" }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "GroceryStore",
            name: settings?.store_name ?? "De Silva Mini Mart",
            url: "https://grocery-plan-pro.lovable.app/",
            description:
              settings?.description ??
              "A neighbourhood mini mart stocking daily essentials, available to reserve online for store pickup.",
            ...(settings?.phone ? { telephone: settings.phone } : {}),
            ...(settings?.email ? { email: settings.email } : {}),
            currenciesAccepted: "PHP",
            paymentAccepted: "Cash",
          }),
        },
      ],
    };
  },
  component: Home,
});

function Home() {
  const { data } = useSuspenseQuery(storefrontQuery);
  const settings = data.settings;
  const featured = data.products.filter((p) => p.stock_qty > 0).slice(0, 8);

  return (
    <StoreShell
      storeName={settings?.store_name}
      phone={settings?.phone}
      email={settings?.email}
      pickupInstructions={settings?.pickup_instructions}
    >
      <section className="border-b border-border bg-accent/50">
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-14 md:grid-cols-2 md:py-20">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-highlight/15 px-3 py-1 text-xs font-medium text-highlight">
              Store pickup only · No delivery fees
            </span>
            <h1 className="mt-4 text-4xl leading-tight font-700 text-primary md:text-5xl">
              {STORE_TAGLINE}
            </h1>
            <p className="mt-4 max-w-md text-base text-muted-foreground">
              {settings?.description ??
                "Reserve your groceries from De Silva Mini Mart online and collect them at the counter. Pay when you pick up."}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button asChild size="lg" className="gap-2 rounded-full">
                <Link to="/shop" search={{ q: "", category: "", sort: "name" }}>
                  Start shopping <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="rounded-full">
                <Link to="/orders">Track my order</Link>
              </Button>
            </div>
          </div>
          <div className="flex justify-center">
            <div className="rounded-full bg-card p-6 shadow-lg">
              <StoreLogo className="h-56 w-56 md:h-72 md:w-72" />
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-12">
        <h2 className="text-2xl font-700">Shop by category</h2>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {data.categories.map((category) => (
            <Link
              key={category.id}
              to="/shop"
              search={{ category: category.slug, q: "" }}
              className="rounded-2xl border border-border bg-card px-4 py-5 text-center font-medium shadow-sm transition-colors hover:border-leaf hover:bg-accent"
            >
              {category.name}
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-4">
        <div className="flex items-end justify-between gap-4">
          <h2 className="text-2xl font-700">Fresh on the shelves</h2>
          <Link to="/shop" search={{ q: "", category: "", sort: "name" }} className="text-sm font-medium text-primary underline underline-offset-4">
            View all products
          </Link>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {featured.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14">
        <h2 className="text-2xl font-700">How pickup works</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {[
            {
              icon: ShoppingBasket,
              title: "1. Fill your basket",
              body: "Browse the catalog and add what you need. Stock counts are live from the store.",
            },
            {
              icon: ClipboardCheck,
              title: "2. Reserve your order",
              body: "Give your name and mobile number. You'll get an order number and a private tracking link.",
            },
            {
              icon: Store,
              title: "3. Pick up and pay",
              body: "We'll prepare your order. Show your order number at the counter and pay in store.",
            },
          ].map((step) => (
            <div key={step.title} className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <div className="flex size-11 items-center justify-center rounded-full bg-leaf/15 text-leaf-foreground">
                <step.icon className="size-5" />
              </div>
              <h3 className="mt-4 text-lg">{step.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{step.body}</p>
            </div>
          ))}
        </div>
      </section>
    </StoreShell>
  );
}
