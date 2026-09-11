import * as React from "react";
import { Link } from "@tanstack/react-router";
import { LayoutGrid, List, Search, ShoppingBasket } from "lucide-react";
import type { PublicCategory, PublicProduct } from "@/lib/storefront.functions";
import { CATALOG_PAGE_SIZE } from "@/lib/storefront.functions";
import { ProductCard } from "@/components/store/ProductCard";
import { useCatalogSearch } from "@/lib/use-catalog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useCart } from "@/lib/cart";
import { formatPeso } from "@/lib/format";

/**
 * Ordering-first product menu.
 * Searching, filtering and paging all happen on the server — the browser never
 * downloads the whole catalog. Basket contents are untouched while filtering.
 */
export function ProductMenu({
  initialProducts,
  initialTotal,
  categories,
  initialQuery = "",
  initialCategory = "",
}: {
  initialProducts: PublicProduct[];
  initialTotal: number;
  categories: PublicCategory[];
  initialQuery?: string;
  initialCategory?: string;
}) {
  const { count, subtotalCents } = useCart();
  const [term, setTerm] = React.useState(initialQuery);
  const [search, setSearch] = React.useState(initialQuery);
  const [category, setCategory] = React.useState(initialCategory);
  const [view, setView] = React.useState<"list" | "grid">("list");
  const [page, setPage] = React.useState(0);
  const [pages, setPages] = React.useState<PublicProduct[][]>([]);

  // Debounced server search — typing does not refetch on every keystroke.
  React.useEffect(() => {
    const id = window.setTimeout(() => setSearch(term.trim()), 300);
    return () => window.clearTimeout(id);
  }, [term]);

  React.useEffect(() => {
    setPage(0);
    setPages([]);
  }, [search, category]);

  const { products, total, fetching } = useCatalogSearch({
    search,
    category,
    page,
    initialProducts,
    initialTotal,
  });

  React.useEffect(() => {
    if (products.length === 0 && page === 0) {
      setPages([]);
      return;
    }
    setPages((prev) => {
      const next = prev.slice(0, page);
      next[page] = products;
      return next;
    });
  }, [products, page]);

  const shown = React.useMemo(() => pages.flat().filter(Boolean), [pages]);
  const hasMore = shown.length < total;

  return (
    <div className="pb-28">
      <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-20 border-b border-border bg-background/95 px-3 py-2 backdrop-blur">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Search name, code or barcode"
              className="h-10 rounded-full pl-9"
              inputMode="search"
              aria-label="Search products"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-10 shrink-0 rounded-full"
            aria-label={view === "list" ? "Switch to grid view" : "Switch to list view"}
            onClick={() => setView((v) => (v === "list" ? "grid" : "list"))}
          >
            {view === "list" ? <LayoutGrid className="size-4" /> : <List className="size-4" />}
          </Button>
        </div>

        <div className="mt-2 -mx-3 flex gap-1.5 overflow-x-auto px-3 pb-1">
          <button
            type="button"
            onClick={() => setCategory("")}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap ${
              category === "" ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"
            }`}
          >
            All
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap ${
                category === c.id
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary text-secondary-foreground"
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      <p className="px-3 pt-2 text-[11px] text-muted-foreground">
        {total === 0 ? "No products found" : `${shown.length} of ${total} products`}
      </p>

      {shown.length === 0 && !fetching ? (
        <p className="px-4 py-12 text-center text-sm text-muted-foreground">
          Nothing matched that search. Try another name, product code or barcode.
        </p>
      ) : view === "list" ? (
        <div className="divide-y divide-border">
          {shown.map((p) => (
            <ProductCard key={p.id} product={p} variant="list" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 p-3 min-[360px]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-6">
          {shown.map((p) => (
            <ProductCard key={p.id} product={p} variant="grid" />
          ))}
        </div>
      )}

      {fetching && (
        <p className="py-4 text-center text-xs text-muted-foreground">Loading products…</p>
      )}

      {hasMore && !fetching && (
        <div className="p-4 text-center">
          <Button
            type="button"
            variant="outline"
            className="rounded-full"
            onClick={() => setPage((p) => p + 1)}
          >
            Load next {Math.min(CATALOG_PAGE_SIZE, total - shown.length)} products
          </Button>
        </div>
      )}

      {count > 0 && (
        <div className="fixed inset-x-0 bottom-16 z-30 px-3 pb-[env(safe-area-inset-bottom)]">
          <Button
            asChild
            className="h-12 w-full justify-between rounded-full px-5 shadow-lg"
            size="lg"
          >
            <Link to="/cart">
              <span className="flex items-center gap-2">
                <ShoppingBasket className="size-4" />
                {count} item{count === 1 ? "" : "s"}
              </span>
              <span className="font-display font-700">{formatPeso(subtotalCents)}</span>
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}
