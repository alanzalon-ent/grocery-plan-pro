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
        {product.is_sakada_price && (
          <Badge className="absolute top-2 left-2 bg-highlight text-highlight-foreground">
            SAKADA
          </Badge>
        )}
      </Link>

      <div className="flex flex-1 flex-col gap-1 p-3">
        <Link to="/product/$slug" params={{ slug: product.slug }} className="line-clamp-2 text-sm font-medium">
          {product.name}
        </Link>
        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <span className="font-display text-base font-700 text-primary">
            {formatPeso(product.price_cents)}
          </span>
          <Button
            size="icon"
            className="size-9 rounded-full"
            aria-label={`Add ${product.name} to basket`}
            onClick={() => {
              add(
                {
                  product_id: product.id,
                  slug: product.slug,
                  name: product.name,
                  price_cents: product.price_cents,
                  image_url: product.image_url,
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

