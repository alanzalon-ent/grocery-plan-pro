import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { getMyCatalog, type PublicProduct } from "./storefront.functions";
import { useSession } from "./use-session";
import { useCart } from "./cart";

export type SakadaStore = {
  store_name: string;
  sakada_status: "pending" | "approved" | "rejected" | "suspended";
} | null;

/**
 * Returns the catalog the *server* says this viewer may have.
 * Signed-in customers get the authenticated catalog (which applies SAKADA
 * wholesale pricing only when the server confirms an approved store);
 * everyone else keeps the public catalog. Cart lines are repriced to match.
 */
export function useCatalog(publicProducts: PublicProduct[]) {
  const { user } = useSession();
  const { reprice } = useCart();

  const { data } = useQuery({
    queryKey: ["my-catalog", user?.id ?? "anon"],
    queryFn: () => getMyCatalog(),
    enabled: Boolean(user),
    staleTime: 60_000,
  });

  const products = data?.products ?? publicProducts;
  const store: SakadaStore = data?.store ?? null;
  const sakadaActive = store?.sakada_status === "approved";

  React.useEffect(() => {
    reprice(
      products.map((p) => ({
        product_id: p.id,
        price_cents: p.price_cents,
        name: p.name,
      })),
    );
  }, [products, reprice]);

  return { products, store, sakadaActive };
}
