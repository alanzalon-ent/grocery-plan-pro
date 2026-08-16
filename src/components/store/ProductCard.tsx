import * as React from "react";
import { Link } from "@tanstack/react-router";
import { Info } from "lucide-react";
import type { PublicProduct } from "@/lib/storefront.functions";
import { formatPeso } from "@/lib/format";
import { useCart } from "@/lib/cart";
import { Badge } from "@/components/ui/badge";

type Variant = "list" | "grid";

/**
 * POS-style product row/tile. One tap anywhere adds 1 to the cart.
 * Colors come from theme tokens only.
 */
export function ProductCard({ product, variant = "grid" }: { product: PublicProduct; variant?: Variant }) {
  const { add } = useCart();
  const [pulses, setPulses] = React.useState<number[]>([]);
  const [pressed, setPressed] = React.useState(false);
  const seq = React.useRef(0);

  const handleAdd = () => {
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
    const id = ++seq.current;
    setPulses((p) => [...p, id]);
    window.setTimeout(() => setPulses((p) => p.filter((x) => x !== id)), 600);
    setPressed(true);
    window.setTimeout(() => setPressed(false), 180);
  };

  const priceEl = (
    <span className="font-display text-base font-700 text-primary sm:text-lg">
      {formatPeso(product.price_cents)}
    </span>
  );

  const sakadaBadge = product.is_sakada_price ? (
    <Badge className="shrink-0 bg-highlight text-highlight-foreground">SAKADA</Badge>
  ) : null;

  const infoLink = (
    <Link
      to="/product/$slug"
      params={{ slug: product.slug }}
      aria-label={`View details for ${product.name}`}
      onClick={(e) => e.stopPropagation()}
      className="absolute right-1.5 bottom-1.5 rounded-full p-1.5 text-muted-foreground/70 transition-colors hover:bg-accent hover:text-accent-foreground"
    >
      <Info className="size-4" />
    </Link>
  );

  const pulseLayer = (
    <span className="pointer-events-none absolute inset-x-0 top-1 flex justify-center">
      {pulses.map((id) => (
        <span
          key={id}
          className="pos-plus-one absolute rounded-full bg-primary px-2 py-0.5 text-xs font-700 text-primary-foreground shadow"
        >
          +1
        </span>
      ))}
    </span>
  );

  if (variant === "list") {
    return (
      <div className="relative">
        <button
          type="button"
          onClick={handleAdd}
          aria-label={`Add ${product.name} to basket`}
          className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-[background-color] duration-150 select-none hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-none active:bg-accent/70 sm:py-4 ${
            pressed ? "bg-accent/70" : ""
          }`}
        >
          <span className="min-w-0 flex-1 truncate text-sm leading-snug font-medium sm:text-base">
            {product.name}
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {sakadaBadge}
            {priceEl}
          </span>
        </button>
        {infoLink}
        {pulseLayer}
      </div>
    );
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleAdd}
        aria-label={`Add ${product.name} to basket`}
        className={`flex h-full w-full flex-col gap-1.5 rounded-2xl border border-border bg-card p-3 text-left shadow-sm transition-[transform,box-shadow,background-color] duration-150 select-none hover:bg-accent/40 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:scale-[0.97] sm:p-3.5 ${
          pressed ? "scale-[0.97] bg-accent/60 shadow-md" : ""
        }`}
      >
        <span className="line-clamp-2 text-sm leading-snug font-medium sm:text-base">
          {product.name}
        </span>
        <span className="flex items-center gap-2">
          {sakadaBadge}
          {priceEl}
        </span>
      </button>
      {infoLink}
      {pulseLayer}
    </div>
  );
}
