import * as React from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { storefrontQuery } from "@/lib/storefront-query";
import { StoreShell } from "@/components/store/StoreShell";
import { ProductCard } from "@/components/store/ProductCard";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type ShopSearch = { q: string; category: string; sort?: string };

export const Route = createFileRoute("/shop")({
  validateSearch: (search: Record<string, unknown>): ShopSearch => ({
    q: typeof search["q"] === "string" ? search["q"] : "",
    category: typeof search["category"] === "string" ? search["category"] : "",
    sort: typeof search["sort"] === "string" ? search["sort"] : "name",
  }),
  head: () => ({
    meta: [
      { title: "Shop Groceries | De Silva Mini Mart" },
      {
        name: "description",
        content:
          "Browse rice, canned goods, snacks, beverages, household and personal care items available for store pickup at De Silva Mini Mart.",
      },
      { property: "og:title", content: "Shop Groceries | De Silva Mini Mart" },
      {
        property: "og:description",
        content: "Live stock counts on every daily essential. Reserve online, pick up in store.",
      },
      { property: "og:url", content: "https://grocery-plan-pro.lovable.app/shop" },
    ],
    links: [{ rel: "canonical", href: "https://grocery-plan-pro.lovable.app/shop" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Shop Groceries | De Silva Mini Mart",
          url: "https://grocery-plan-pro.lovable.app/shop",
          description:
            "Grocery catalog at De Silva Mini Mart: rice, canned goods, snacks, beverages, household and personal care.",
          isPartOf: {
            "@type": "WebSite",
            name: "De Silva Mini Mart",
            url: "https://grocery-plan-pro.lovable.app",
          },
        }),
      },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(storefrontQuery),
  component: Shop,
});

function Shop() {
  const { data } = useSuspenseQuery(storefrontQuery);
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/shop" });
  const [term, setTerm] = React.useState(search.q);

  React.useEffect(() => setTerm(search.q), [search.q]);

  const products = React.useMemo(() => {
    const q = search.q.trim().toLowerCase();
    const categoryId = data.categories.find((c) => c.slug === search.category)?.id;
    let list = data.products.filter((p) => {
      if (categoryId && p.category_id !== categoryId) return false;
      if (!q) return true;
      return `${p.name} ${p.sku} ${p.description ?? ""}`.toLowerCase().includes(q);
    });
    if (search.sort === "price-asc") list = [...list].sort((a, b) => a.price_cents - b.price_cents);
    else if (search.sort === "price-desc") list = [...list].sort((a, b) => b.price_cents - a.price_cents);
    else list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }, [data, search]);

  const setSearch = (next: Partial<ShopSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...next }), replace: true });

  return (
    <StoreShell
      storeName={data.settings?.store_name}
      phone={data.settings?.phone}
      email={data.settings?.email}
      pickupInstructions={data.settings?.pickup_instructions}
    >
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="text-3xl font-700 text-primary">Shop</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {products.length} product{products.length === 1 ? "" : "s"} available for store pickup.
        </p>

        <form
          className="mt-6 flex flex-col gap-3 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch({ q: term });
          }}
        >
          <div className="relative flex-1">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Search products, e.g. rice, coffee, soap"
              className="pl-9"
              aria-label="Search products"
            />
          </div>
          <Select
            value={search.category || "all"}
            onValueChange={(value) => setSearch({ category: value === "all" ? "" : value })}
          >
            <SelectTrigger className="sm:w-52" aria-label="Filter by category">
              <SelectValue placeholder="All categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {data.categories.map((c) => (
                <SelectItem key={c.id} value={c.slug}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={search.sort ?? "name"} onValueChange={(value) => setSearch({ sort: value })}>
            <SelectTrigger className="sm:w-44" aria-label="Sort products">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="name">Name (A–Z)</SelectItem>
              <SelectItem value="price-asc">Price: low to high</SelectItem>
              <SelectItem value="price-desc">Price: high to low</SelectItem>
            </SelectContent>
          </Select>
          <Button type="submit">Search</Button>
        </form>

        {products.length === 0 ? (
          <div className="mt-14 rounded-2xl border border-dashed border-border p-12 text-center">
            <p className="font-medium">No products match your search.</p>
            <Button
              variant="link"
              onClick={() => {
                setTerm("");
                setSearch({ q: "", category: "" });
              }}
            >
              Clear filters
            </Button>
          </div>
        ) : (
          <div className="mt-7 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </StoreShell>
  );
}
