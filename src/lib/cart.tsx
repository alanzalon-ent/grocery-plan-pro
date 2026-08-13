import * as React from "react";

export type CartLine = {
  product_id: string;
  slug: string;
  name: string;
  unit: string;
  price_cents: number;
  image_url: string | null;
  quantity: number;
  stock_qty: number;
};

type CartContextValue = {
  lines: CartLine[];
  count: number;
  subtotalCents: number;
  add: (line: Omit<CartLine, "quantity">, quantity?: number) => void;
  setQuantity: (productId: string, quantity: number) => void;
  remove: (productId: string) => void;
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
    const clamp = (qty: number, stock: number) => Math.max(1, Math.min(qty, Math.max(stock, 1)));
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
                ? { ...l, ...line, quantity: clamp(l.quantity + quantity, line.stock_qty) }
                : l,
            );
          }
          return [...prev, { ...line, quantity: clamp(quantity, line.stock_qty) }];
        }),
      setQuantity: (productId, quantity) =>
        setLines((prev) =>
          prev.map((l) =>
            l.product_id === productId ? { ...l, quantity: clamp(quantity, l.stock_qty) } : l,
          ),
        ),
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
