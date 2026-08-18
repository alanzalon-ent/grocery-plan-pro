import * as React from "react";
import { Leaf, Minus, Plus } from "lucide-react";
import type { PublicProduct } from "@/lib/storefront.functions";
import { formatPeso } from "@/lib/format";
import { useCart } from "@/lib/cart";
import { Badge } from "@/components/ui/badge";

type Variant = "list" | "grid";

function Thumb({ product, className }: { product: PublicProduct; className: string }) {
  return (
    <div className={`${className} shrink-0 overflow-hidden rounded-xl bg-secondary`}>
      {product.image_url ? (
        <img
          src={product.image_url}
          alt={product.name}
          loading="lazy"
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-secondary-foreground/40">
          <Leaf className="size-5" />
        </div>
      )}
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
 * No SKU, barcode, stock, cost, or other technical fields.
 */
export function ProductCard({ product, variant = "grid" }: { product: PublicProduct; variant?: Variant }) {
  const { add, setQuantity, lines } = useCart();
  const line = lines.find((l) => l.product_id === product.id);
  const qty = line?.quantity ?? 0;
  const [pulses, setPulses] = React.useState<number[]>([]);
  const seq = React.useRef(0);

  const handleAdd = (e?: React.MouseEvent) => {
    e?.stopPropagation();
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
  };

  const handleDec = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setQuantity(product.id, qty - 1);
  };

  const price = (
    <span className="flex items-baseline gap-1">
      {product.is_sakada_price && (
        <span className="text-xs text-muted-foreground line-through">
          {formatPeso(product.regular_price_cents)}
        </span>
      )}
      <span className="font-display text-sm font-700 text-primary sm:text-base">
        {formatPeso(product.price_cents)}
      </span>
    </span>
  );

  const control =
    qty > 0 ? (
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
          aria-label={`Add one ${product.name}`}
          className="grid size-8 place-items-center rounded-full bg-primary text-primary-foreground active:scale-95"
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
        className={`relative flex items-center gap-3 px-3 py-2 ${qty > 0 ? "bg-accent/40" : ""}`}
        onClick={(e) => {
          if (qty === 0 && !(e.target as HTMLElement).closest("button")) handleAdd();
        }}
      >
        <Thumb product={product} className="size-12" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm leading-tight font-medium">{product.name}</p>
          <span className="mt-0.5 flex items-center gap-1.5">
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
      className={`relative flex flex-col gap-1.5 rounded-xl border border-border bg-card p-2 ${
        qty > 0 ? "border-primary/50 bg-accent/40" : ""
      }`}
      onClick={(e) => {
        if (qty === 0 && !(e.target as HTMLElement).closest("button")) handleAdd();
      }}
    >
      <Thumb product={product} className="aspect-square w-full" />
      <p className="line-clamp-2 min-h-8 text-xs leading-tight font-medium">{product.name}</p>
      <div className="flex items-center justify-between gap-1">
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
