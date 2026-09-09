import { Store } from "lucide-react";

/**
 * Customer-facing notice: the app currently supports STORE PICKUP ONLY,
 * and delivery is coming soon. Shown only on customer storefront pages
 * (Shop, Cart, Checkout). Never rendered on Staff/Admin operations pages.
 */
export function ServiceNotice({ variant = "full" }: { variant?: "full" | "compact" }) {
  if (variant === "compact") {
    return (
      <div
        role="note"
        className="flex items-center gap-2 rounded-xl border border-highlight/40 bg-highlight/10 px-3 py-2 text-sm"
      >
        <Store className="size-4 shrink-0 text-highlight" />
        <span className="text-foreground">
          <span className="font-medium">Pickup only muna.</span>{" "}
          <span className="text-muted-foreground">Delivery service coming soon.</span>
        </span>
      </div>
    );
  }

  return (
    <section
      role="note"
      aria-label="Pickup only notice"
      className="mx-auto mt-3 max-w-4xl px-4"
    >
      <div className="flex items-start gap-3 rounded-2xl border border-highlight/40 bg-highlight/10 px-4 py-3">
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-highlight/20 text-highlight">
          <Store className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-base font-700 text-highlight">Pickup only muna</h2>
          <p className="mt-0.5 text-sm leading-snug text-foreground">
            Sa ngayon, store pickup pa lang ang available. Ginagawa pa namin ang
            delivery service at magiging available din ito soon.
          </p>
        </div>
      </div>
    </section>
  );
}
