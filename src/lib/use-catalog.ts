import * as React from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  CATALOG_PAGE_SIZE,
  priceCartLines,
  priceMyCartLines,
  searchCatalog,
  searchMyCatalog,
  type PublicProduct,
} from "./storefront.functions";
import { useSession } from "./use-session";
import { useCart } from "./cart";

export type SakadaStore = {
  store_name: string;
  sakada_status: "pending" | "approved" | "rejected" | "suspended";
} | null;

/**
 * Server-side paged + searched catalog.
 * Signed-in customers get the authenticated catalog (which applies SAKADA
 * wholesale pricing only when the server confirms an approved store).
 */
export function useCatalogSearch({
  search,
  category,
  page,
  initialProducts,
  initialTotal,
}: {
  search: string;
  category: string;
  page: number;
  initialProducts?: PublicProduct[];
  initialTotal?: number;
}) {
  const { user } = useSession();
  const offset = page * CATALOG_PAGE_SIZE;
  const isFirstUnfiltered = !search && !category && offset === 0;

  const { data, isFetching } = useQuery({
    queryKey: ["catalog", user?.id ?? "anon", search, category, offset],
    queryFn: () =>
      user
        ? searchMyCatalog({ data: { search, category, limit: CATALOG_PAGE_SIZE, offset } })
        : searchCatalog({ data: { search, category, limit: CATALOG_PAGE_SIZE, offset } }),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    ...(isFirstUnfiltered && initialProducts && !user
      ? { initialData: { products: initialProducts, total: initialTotal ?? initialProducts.length, store: null } }
      : {}),
  });

  return {
    products: data?.products ?? (isFirstUnfiltered ? (initialProducts ?? []) : []),
    total: data?.total ?? initialTotal ?? 0,
    store: (data?.store ?? null) as SakadaStore,
    loading: isFetching && !data,
    fetching: isFetching,
  };
}

/**
 * Keeps basket lines priced by the server (SAKADA aware) without downloading
 * the catalog, and exposes the viewer's SAKADA store status.
 */
export function useCartPricing() {
  const { user } = useSession();
  const { lines, reprice } = useCart();
  const ids = React.useMemo(
    () =>
      Array.from(new Set(lines.map((l) => l.product_id)))
        .sort()
        .slice(0, 200),
    [lines],
  );
  const idKey = ids.join(",");

  const { data } = useQuery({
    queryKey: ["cart-pricing", user?.id ?? "anon", idKey],
    queryFn: () =>
      user
        ? priceMyCartLines({ data: { ids } })
        : priceCartLines({ data: { ids } }).then((r) => ({ ...r, store: null })),
    enabled: ids.length > 0,
    staleTime: 30_000,
  });

  const products = React.useMemo(() => data?.products ?? [], [data]);

  React.useEffect(() => {
    if (products.length === 0) return;
    reprice(products);
  }, [products, reprice]);

  const store = (data?.store ?? null) as SakadaStore;
  return { store, sakadaActive: store?.sakada_status === "approved", products };
}
