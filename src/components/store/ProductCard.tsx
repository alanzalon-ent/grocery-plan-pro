import { Link } from "@tanstack/react-router";
import { Plus, Leaf } from "lucide-react";
import { toast } from "sonner";
import type { PublicProduct } from "@/lib/storefront.functions";
import { formatPeso } from "@/lib/format";
import { useCart } from "@/lib/cart";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export function ProductCard({ product }: { product: PublicProduct }) {
  const { add } = useCart();
  const out = product.stock_qty <= 0;

  return (
    <div className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition-shadow hover:shadow-md">
      <Link
        to="/product/$slug"
        params={{ slug: product.slug }}
        className="relative block aspect-square overflow-hidden bg-secondary"
      >
        {product.image_url ? (
          <img
            src={product.image_url}
            alt={product.name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-secondary-foreground/40">
            <Leaf className="size-10" />
          </div>
        )}
        {out ? (
          <Badge variant="secondary" className="absolute top-2 left-2 bg-muted text-muted-foreground">
            Out of stock
          </Badge>
        ) : product.stock_qty <= 5 ? (
          <Badge className="absolute top-2 left-2 bg-highlight text-highlight-foreground">
            Only {product.stock_qty} left
          </Badge>
        ) : null}
      </Link>

      <div className="flex flex-1 flex-col gap-1 p-3">
        <Link to="/product/$slug" params={{ slug: product.slug }} className="line-clamp-2 text-sm font-medium">
          {product.name}
        </Link>
        <span className="text-xs text-muted-foreground">per {product.unit}</span>
        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <span className="font-display text-base font-700 text-primary">
            {formatPeso(product.price_cents)}
          </span>
          <Button
            size="icon"
            className="size-9 rounded-full"
            disabled={out}
            aria-label={`Add ${product.name} to basket`}
            onClick={() => {
              add(
                {
                  product_id: product.id,
                  slug: product.slug,
                  name: product.name,
                  unit: product.unit,
                  price_cents: product.price_cents,
                  image_url: product.image_url,
                  stock_qty: product.stock_qty,
                },
                1,
              );
              toast.success(`${product.name} added to your basket`);
            }}
          >
            <Plus className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
