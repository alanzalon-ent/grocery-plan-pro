import * as React from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { LayoutGrid, List, Search } from "lucide-react";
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

type ShopSearch = { q: string; category: string; sort?: string; view?: string };

const BATCH = 500;

export const Route = createFileRoute("/shop")({
  validateSearch: (search: Record<string, unknown>): ShopSearch => ({
    q: typeof search["q"] === "string" ? search["q"] : "",
    category: typeof search["category"] === "string" ? search["category"] : "",
    sort: typeof search["sort"] === "string" ? search["sort"] : "name",
    view: typeof search["view"] === "string" ? search["view"] : "grid",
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
  const [visible, setVisible] = React.useState(BATCH);

  const view: "list" | "grid" = search.view === "list" ? "list" : "grid";

  React.useEffect(() => setTerm(search.q), [search.q]);
  // Reset window whenever filters/sort change so we never over-render.
  React.useEffect(() => setVisible(BATCH), [search.q, search.category, search.sort]);

  const products = React.useMemo(() => {
    const q = search.q.trim().toLowerCase();
    const categoryId = data.categories.find((c) => c.slug === search.category)?.id;
    let list = data.products.filter((p) => {
      if (categoryId && p.category_id !== categoryId) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q);
    });
    if (search.sort === "price-asc") list = [...list].sort((a, b) => a.price_cents - b.price_cents);
    else if (search.sort === "price-desc") list = [...list].sort((a, b) => b.price_cents - a.price_cents);
    else list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }, [data, search]);

  const shown = products.slice(0, visible);
  const hasMore = visible < products.length;

  const setSearch = (next: Partial<ShopSearch>) =>
    navigate({ to: "/shop", search: (prev) => ({ ...prev, ...next }), replace: true });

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

        <div className="mt-5 flex items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">
            Showing {shown.length} of {products.length}
          </span>
          <div className="inline-flex overflow-hidden rounded-lg border border-border">
            <Button
              type="button"
              variant={view === "list" ? "default" : "ghost"}
              size="sm"
              className="rounded-none"
              aria-pressed={view === "list"}
              onClick={() => setSearch({ view: "list" })}
            >
              <List className="size-4" />
              <span className="ml-1.5 hidden sm:inline">List</span>
            </Button>
            <Button
              type="button"
              variant={view === "grid" ? "default" : "ghost"}
              size="sm"
              className="rounded-none"
              aria-pressed={view === "grid"}
              onClick={() => setSearch({ view: "grid" })}
            >
              <LayoutGrid className="size-4" />
              <span className="ml-1.5 hidden sm:inline">Grid</span>
            </Button>
          </div>
        </div>

        {shown.length === 0 ? (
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
        ) : view === "list" ? (
          <div className="mt-5 overflow-hidden rounded-xl border border-border bg-card">
            {shown.map((product) => (
              <div key={product.id} className="border-b border-border last:border-b-0">
                <ProductCard product={product} variant="list" />
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 sm:gap-4">
            {shown.map((product) => (
              <ProductCard key={product.id} product={product} variant="grid" />
            ))}
          </div>
        )}

        {hasMore && (
          <div className="mt-8 flex justify-center">
            <Button variant="outline" onClick={() => setVisible((v) => v + BATCH)}>
              Load more ({products.length - visible} remaining)
            </Button>
          </div>
        )}
      </div>
    </StoreShell>
  );
}
