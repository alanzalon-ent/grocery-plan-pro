import * as React from "react";
import { Link } from "@tanstack/react-router";
import { LayoutGrid, List, Search, ShoppingBasket } from "lucide-react";
import type { PublicCategory, PublicProduct } from "@/lib/storefront.functions";
import { ProductCard } from "@/components/store/ProductCard";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useCart } from "@/lib/cart";
import { formatPeso } from "@/lib/format";

const BATCH = 500;

/**
 * Compact, ordering-first product menu.
 * Phone: dense rows. Tablet: multi-column touch grid.
 */
export function ProductMenu({
  products,
  categories,
  initialQuery = "",
  initialCategory = "",
}: {
  products: PublicProduct[];
  categories: PublicCategory[];
  initialQuery?: string;
  initialCategory?: string;
}) {
  const { count, subtotalCents } = useCart();
  const [term, setTerm] = React.useState(initialQuery);
  const [category, setCategory] = React.useState(initialCategory);
  const [view, setView] = React.useState<"list" | "grid">("list");
  const [visible, setVisible] = React.useState(BATCH);

  React.useEffect(() => setVisible(BATCH), [term, category]);

  const filtered = React.useMemo(() => {
    const q = term.trim().toLowerCase();
    const categoryId = categories.find((c) => c.slug === category)?.id;
    return products
      .filter((p) => {
        if (categoryId && p.category_id !== categoryId) return false;
        if (!q) return true;
        return p.name.toLowerCase().includes(q);
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [products, categories, term, category]);

  const shown = filtered.slice(0, visible);

  return (
    <div className="mx-auto max-w-4xl">
      <div className="sticky top-14 z-30 space-y-2 border-b border-border bg-background/95 px-3 py-2 backdrop-blur">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Search products"
              className="h-9 rounded-full pl-9"
              aria-label="Search products"
            />
          </div>
          <div className="flex shrink-0 overflow-hidden rounded-full border border-border">
            <button
              type="button"
              aria-label="List view"
              aria-pressed={view === "list"}
              onClick={() => setView("list")}
              className={`grid size-9 place-items-center ${view === "list" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
            >
              <List className="size-4" />
            </button>
            <button
              type="button"
              aria-label="Grid view"
              aria-pressed={view === "grid"}
              onClick={() => setView("grid")}
              className={`grid size-9 place-items-center ${view === "grid" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
            >
              <LayoutGrid className="size-4" />
            </button>
          </div>
        </div>

        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
          <button
            type="button"
            onClick={() => setCategory("")}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${
              category === "" ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"
            }`}
          >
            All
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.slug)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${
                category === c.slug
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary text-secondary-foreground"
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="px-4 py-16 text-center text-sm text-muted-foreground">
          No products match your search.
        </p>
      ) : view === "list" ? (
        <div className="divide-y divide-border">
          {shown.map((p) => (
            <ProductCard key={p.id} product={p} variant="list" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 p-2 sm:grid-cols-4 md:grid-cols-5">
          {shown.map((p) => (
            <ProductCard key={p.id} product={p} variant="grid" />
          ))}
        </div>
      )}

      {visible < filtered.length && (
        <div className="flex justify-center py-4">
          <Button variant="outline" size="sm" onClick={() => setVisible((v) => v + BATCH)}>
            Load more ({filtered.length - visible} left)
          </Button>
        </div>
      )}

      {count > 0 && (
        <div className="fixed inset-x-0 bottom-[3.6rem] z-40 px-3 pb-1">
          <Button asChild className="h-11 w-full justify-between rounded-full shadow-lg">
            <Link to="/cart">
              <span className="flex items-center gap-2">
                <ShoppingBasket className="size-4" />
                View basket · {count} item{count === 1 ? "" : "s"}
              </span>
              <span className="font-700">{formatPeso(subtotalCents)}</span>
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}
