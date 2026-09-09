import * as React from "react";
import { Minus, Plus, ShoppingBasket } from "lucide-react";
import type { PublicProduct } from "@/lib/storefront.functions";
import { formatPeso } from "@/lib/format";
import { useCart } from "@/lib/cart";
import { Badge } from "@/components/ui/badge";

type Variant = "list" | "grid";

/** Most products have no photo, so the empty state stays small and quiet. */
function Thumb({ product, className }: { product: PublicProduct; className: string }) {
  if (!product.image_url) {
    return (
      <div
        className={`${className} grid shrink-0 place-items-center rounded-lg bg-secondary/60 text-secondary-foreground/35`}
        aria-hidden="true"
      >
        <ShoppingBasket className="size-4" />
      </div>
    );
  }
  return (
    <div className={`${className} shrink-0 overflow-hidden rounded-lg bg-secondary`}>
      <img
        src={product.image_url}
        alt={product.name}
        loading="lazy"
        decoding="async"
        width={160}
        height={160}
        sizes="(min-width: 640px) 160px, 96px"
        className="h-full w-full object-cover"
      />
    </div>
  );

}

function SakadaBadge() {
  return (
    <Badge className="h-4 shrink-0 rounded-full bg-highlight px-1.5 text-[10px] leading-none text-highlight-foreground">
      SAKADA
    </Badge>
  );
}

/**
 * Compact ordering row/tile: image, name, price, add/quantity control only.
 * No SKU, barcode, stock number, cost, or other technical fields.
 */
export function ProductCard({ product, variant = "grid" }: { product: PublicProduct; variant?: Variant }) {
  const { add, setQuantity, lines } = useCart();
  const line = lines.find((l) => l.product_id === product.id);
  const qty = line?.quantity ?? 0;
  const [pulses, setPulses] = React.useState<number[]>([]);
  const seq = React.useRef(0);

  const tracked = typeof product.stock_qty === "number";
  const soldOut = tracked && (product.stock_qty ?? 0) <= 0;
  const maxQty = tracked ? Math.min(product.stock_qty ?? 0, 999) : 999;
  const atMax = qty >= maxQty;

  const handleAdd = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (soldOut || atMax) return;
    add(
      {
        product_id: product.id,
        slug: product.slug,
        name: product.name,
        price_cents: product.price_cents,
        regular_price_cents: product.regular_price_cents,
        is_sakada_price: product.is_sakada_price,
        stock_qty: product.stock_qty,
        image_url: product.image_url,
      },
      1,
    );
    const id = ++seq.current;
    setPulses((p) => [...p, id]);
    window.setTimeout(() => setPulses((p) => p.filter((x) => x !== id)), 600);
  };

  const handleDec = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setQuantity(product.id, qty - 1);
  };

  const price = (
    <span className="flex flex-wrap items-baseline gap-x-1">
      {product.is_sakada_price && (
        <span className="text-[11px] text-muted-foreground line-through">
          {formatPeso(product.regular_price_cents)}
        </span>
      )}
      <span
        className={`font-display text-sm font-700 sm:text-base ${
          product.is_sakada_price ? "text-highlight" : "text-primary"
        }`}
      >
        {formatPeso(product.price_cents)}
      </span>
    </span>
  );

  const soldOutTag = (
    <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-700 text-muted-foreground">
      Sold out
    </span>
  );

  const control = soldOut ? (
    soldOutTag
  ) : qty > 0 ? (
    <div className="flex shrink-0 items-center rounded-full border border-border bg-background">
      <button
        type="button"
        onClick={handleDec}
        aria-label={`Remove one ${product.name}`}
        className="grid size-8 place-items-center rounded-full text-muted-foreground active:scale-95"
      >
        <Minus className="size-3.5" />
      </button>
      <span className="min-w-6 text-center text-sm font-700 tabular-nums">{qty}</span>
      <button
        type="button"
        onClick={handleAdd}
        disabled={atMax}
        aria-label={`Add one ${product.name}`}
        className="grid size-8 place-items-center rounded-full bg-primary text-primary-foreground active:scale-95 disabled:opacity-40"
      >
        <Plus className="size-3.5" />
      </button>
    </div>
  ) : (
    <button
      type="button"
      onClick={handleAdd}
      aria-label={`Add ${product.name} to basket`}
      className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-transform active:scale-90"
    >
      <Plus className="size-4" />
    </button>
  );

  const pulseLayer = (
    <span className="pointer-events-none absolute inset-x-0 top-0 flex justify-center">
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
      <div
        className={`relative flex items-center gap-3 px-3 py-2 ${qty > 0 ? "bg-accent/40" : ""} ${
          soldOut ? "opacity-60" : ""
        }`}
        onClick={(e) => {
          if (qty === 0 && !(e.target as HTMLElement).closest("button")) handleAdd();
        }}
      >
        <Thumb product={product} className="size-11" />
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-snug font-medium break-words">{product.name}</p>
          <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
            {price}
            {product.is_sakada_price && <SakadaBadge />}
          </span>
        </div>
        {control}
        {pulseLayer}
      </div>
    );
  }

  return (
    <div
      className={`relative flex flex-col gap-1 rounded-xl border border-border bg-card p-2 ${
        qty > 0 ? "border-primary/50 bg-accent/40" : ""
      } ${soldOut ? "opacity-60" : ""}`}
      onClick={(e) => {
        if (qty === 0 && !(e.target as HTMLElement).closest("button")) handleAdd();
      }}
    >
      {product.image_url ? (
        <Thumb product={product} className="aspect-square w-full" />
      ) : (
        <Thumb product={product} className="h-8 w-full" />
      )}
      <p
        className="min-h-[2.1rem] overflow-hidden text-[11px] leading-tight font-medium break-words sm:text-xs"
        style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}
        title={product.name}
      >
        {product.name}
      </p>
      <div className="flex items-end justify-between gap-1">
        <span className="flex min-w-0 flex-col">
          {price}
          {product.is_sakada_price && (
            <span className="mt-0.5">
              <SakadaBadge />
            </span>
          )}
        </span>
        {control}
      </div>
      {pulseLayer}
    </div>
  );
}
