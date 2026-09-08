import * as React from "react";

export type CartLine = {
  product_id: string;
  slug: string;
  name: string;
  price_cents: number;
  /** Regular (non-SAKADA) price, so the basket can show the saving. */
  regular_price_cents: number;
  is_sakada_price: boolean;
  /** null = not stock tracked (legacy products stay orderable). */
  stock_qty: number | null;
  image_url: string | null;
  quantity: number;
};

export type RepricedProduct = {
  id: string;
  name: string;
  price_cents: number;
  regular_price_cents: number;
  is_sakada_price: boolean;
  stock_qty: number | null;
};

type CartContextValue = {
  lines: CartLine[];
  count: number;
  subtotalCents: number;
  regularSubtotalCents: number;
  savingsCents: number;
  add: (line: Omit<CartLine, "quantity">, quantity?: number) => void;
  setQuantity: (productId: string, quantity: number) => void;
  remove: (productId: string) => void;
  reprice: (catalog: RepricedProduct[]) => void;
  clear: () => void;
  hydrated: boolean;
};

const STORAGE_KEY = "dsmm.cart.v1";
const CartContext = React.createContext<CartContextValue | null>(null);

/** Tracked stock caps the quantity; untracked (null) products keep the 999 cap. */
function maxFor(stock: number | null | undefined) {
  return typeof stock === "number" ? Math.max(0, Math.min(stock, 999)) : 999;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [lines, setLines] = React.useState<CartLine[]>([]);
  const [hydrated, setHydrated] = React.useState(false);

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CartLine[];
        // Older baskets did not carry SAKADA/stock fields.
        setLines(
          parsed.map((l) => ({
            ...l,
            regular_price_cents: l.regular_price_cents ?? l.price_cents,
            is_sakada_price: Boolean(l.is_sakada_price),
            stock_qty: l.stock_qty ?? null,
          })),
        );
      }
    } catch {
      /* ignore malformed cart */
    }
    setHydrated(true);
  }, []);

  React.useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
    } catch {
      /* storage unavailable */
    }
  }, [lines, hydrated]);

  const value = React.useMemo<CartContextValue>(() => {
    return {
      lines,
      hydrated,
      count: lines.reduce((sum, l) => sum + l.quantity, 0),
      subtotalCents: lines.reduce((sum, l) => sum + l.quantity * l.price_cents, 0),
      regularSubtotalCents: lines.reduce(
        (sum, l) => sum + l.quantity * (l.regular_price_cents || l.price_cents),
        0,
      ),
      savingsCents: lines.reduce(
        (sum, l) => sum + l.quantity * Math.max(0, (l.regular_price_cents || l.price_cents) - l.price_cents),
        0,
      ),
      add: (line, quantity = 1) =>
        setLines((prev) => {
          const cap = maxFor(line.stock_qty);
          if (cap <= 0) return prev;
          const existing = prev.find((l) => l.product_id === line.product_id);
          if (existing) {
            return prev.map((l) =>
              l.product_id === line.product_id
                ? { ...l, ...line, quantity: Math.max(1, Math.min(l.quantity + quantity, cap)) }
                : l,
            );
          }
          return [...prev, { ...line, quantity: Math.max(1, Math.min(quantity, cap)) }];
        }),
      setQuantity: (productId, quantity) =>
        setLines((prev) =>
          quantity <= 0
            ? prev.filter((l) => l.product_id !== productId)
            : prev.map((l) =>
                l.product_id === productId
                  ? { ...l, quantity: Math.max(1, Math.min(quantity, maxFor(l.stock_qty))) }
                  : l,
              ),
        ),

      reprice: (catalog) =>
        setLines((prev) => {
          let changed = false;
          const next = prev.map((l) => {
            const match = catalog.find((c) => c.id === l.product_id);
            if (!match) return l;
            const cap = maxFor(match.stock_qty);
            const quantity = Math.max(1, Math.min(l.quantity, cap || 1));
            if (
              match.price_cents === l.price_cents &&
              match.regular_price_cents === l.regular_price_cents &&
              match.is_sakada_price === l.is_sakada_price &&
              (match.stock_qty ?? null) === l.stock_qty &&
              quantity === l.quantity
            ) {
              return l;
            }
            changed = true;
            return {
              ...l,
              price_cents: match.price_cents,
              regular_price_cents: match.regular_price_cents,
              is_sakada_price: match.is_sakada_price,
              stock_qty: match.stock_qty ?? null,
              name: match.name,
              quantity,
            };
          });
          return changed ? next : prev;
        }),
      remove: (productId) => setLines((prev) => prev.filter((l) => l.product_id !== productId)),
      clear: () => setLines([]),
    };
  }, [lines, hydrated]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = React.useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
