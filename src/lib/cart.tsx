import * as React from "react";

export type CartLine = {
  product_id: string;
  slug: string;
  name: string;
  price_cents: number;
  image_url: string | null;
  quantity: number;
};


type CartContextValue = {
  lines: CartLine[];
  count: number;
  subtotalCents: number;
  add: (line: Omit<CartLine, "quantity">, quantity?: number) => void;
  setQuantity: (productId: string, quantity: number) => void;
  remove: (productId: string) => void;
  reprice: (catalog: Array<{ product_id: string; price_cents: number; name: string }>) => void;
  clear: () => void;
  hydrated: boolean;
};

const STORAGE_KEY = "dsmm.cart.v1";
const CartContext = React.createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [lines, setLines] = React.useState<CartLine[]>([]);
  const [hydrated, setHydrated] = React.useState(false);

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) setLines(JSON.parse(raw) as CartLine[]);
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
    const clamp = (qty: number) => Math.max(1, Math.min(qty, 999));
    return {
      lines,
      hydrated,
      count: lines.reduce((sum, l) => sum + l.quantity, 0),
      subtotalCents: lines.reduce((sum, l) => sum + l.quantity * l.price_cents, 0),
      add: (line, quantity = 1) =>
        setLines((prev) => {
          const existing = prev.find((l) => l.product_id === line.product_id);
          if (existing) {
            return prev.map((l) =>
              l.product_id === line.product_id
                ? { ...l, ...line, quantity: clamp(l.quantity + quantity) }
                : l,
            );
          }
          return [...prev, { ...line, quantity: clamp(quantity) }];
        }),
      setQuantity: (productId, quantity) =>
        setLines((prev) =>
          quantity <= 0
            ? prev.filter((l) => l.product_id !== productId)
            : prev.map((l) => (l.product_id === productId ? { ...l, quantity: clamp(quantity) } : l)),
        ),

      reprice: (catalog) =>
        setLines((prev) => {
          let changed = false;
          const next = prev.map((l) => {
            const match = catalog.find((c) => c.product_id === l.product_id);
            if (!match || match.price_cents === l.price_cents) return l;
            changed = true;
            return { ...l, price_cents: match.price_cents, name: match.name };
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
