import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { storefrontQuery } from "@/lib/storefront-query";
import { StoreShell } from "@/components/store/StoreShell";
import { ProductMenu } from "@/components/store/ProductMenu";
import { ServiceNotice } from "@/components/store/ServiceNotice";

type ShopSearch = { q: string; category: string; sort?: string };

export const Route = createFileRoute("/shop")({
  validateSearch: (search: Record<string, unknown>): ShopSearch => ({
    q: typeof search["q"] === "string" ? search["q"] : "",
    category: typeof search["category"] === "string" ? search["category"] : "",
    sort: typeof search["sort"] === "string" ? search["sort"] : "name",
  }),
  head: () => ({
    meta: [
      { title: "Shop Groceries | De Silva Mini Mart" },
      {
        name: "description",
        content:
          "Browse rice, canned goods, snacks, beverages, household and personal care items available for store pickup at De Silva Mini Mart.",
      },
      { property: "og:title", content: "Shop Groceries | De Silva Mini Mart" },
      {
        property: "og:description",
        content: "Order daily essentials online and pick them up in store.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:url", content: "https://grocery-plan-pro.lovable.app/shop" },
    ],
    links: [{ rel: "canonical", href: "https://grocery-plan-pro.lovable.app/shop" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Shop Groceries | De Silva Mini Mart",
          url: "https://grocery-plan-pro.lovable.app/shop",
          description:
            "Grocery catalog at De Silva Mini Mart: rice, canned goods, snacks, beverages, household and personal care.",
          isPartOf: {
            "@type": "WebSite",
            name: "De Silva Mini Mart",
            url: "https://grocery-plan-pro.lovable.app",
          },
        }),
      },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(storefrontQuery),
  component: Shop,
});

function Shop() {
  const { data } = useSuspenseQuery(storefrontQuery);
  const search = Route.useSearch();

  return (
    <StoreShell storeName={data.settings?.store_name}>
      <h1 className="sr-only">Shop groceries</h1>
      <ServiceNotice variant="full" />
      <ProductMenu
        initialProducts={data.products}
        initialTotal={data.total}
        categories={data.categories}
        initialQuery={search.q}
        initialCategory={search.category}
      />
    </StoreShell>
  );
}
