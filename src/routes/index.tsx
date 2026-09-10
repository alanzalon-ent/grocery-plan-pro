import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { storefrontQuery } from "@/lib/storefront-query";
import { StoreShell } from "@/components/store/StoreShell";
import { ProductMenu } from "@/components/store/ProductMenu";
import { ServiceNotice } from "@/components/store/ServiceNotice";
import { SHARE_IMAGE_URL } from "@/lib/brand";

export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(storefrontQuery),
  head: ({ loaderData }) => {
    const settings = loaderData?.settings;
    return {
      meta: [
        { title: "De Silva Mini Mart | Order Groceries for Store Pickup" },
        {
          name: "description",
          content:
            "Order groceries and daily essentials from De Silva Mini Mart and pick them up in store. Browse the full product menu and reserve your basket.",
        },
        { property: "og:title", content: "De Silva Mini Mart | Order Groceries for Store Pickup" },
        {
          property: "og:description",
          content: "Your daily essentials, always here. Order online, collect at the counter.",
        },
        { property: "og:type", content: "website" },
        { property: "og:image", content: SHARE_IMAGE_URL },
        { property: "og:image:secure_url", content: SHARE_IMAGE_URL },
        { property: "og:image:type", content: "image/jpeg" },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:alt", content: "De Silva Mini Mart Online Ordering logo" },
        { name: "twitter:card", content: "summary_large_image" },
        {
          name: "twitter:title",
          content: "De Silva Mini Mart | Order Groceries for Store Pickup",
        },
        {
          name: "twitter:description",
          content: "Your daily essentials, always here. Order online, collect at the counter.",
        },
        { name: "twitter:image", content: SHARE_IMAGE_URL },
        { name: "twitter:image:alt", content: "De Silva Mini Mart Online Ordering logo" },
        { property: "og:url", content: "https://grocery-plan-pro.lovable.app/" },
      ],
      links: [{ rel: "canonical", href: "https://grocery-plan-pro.lovable.app/" }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "GroceryStore",
            name: settings?.store_name ?? "De Silva Mini Mart",
            url: "https://grocery-plan-pro.lovable.app/",
            description:
              settings?.description ??
              "A neighbourhood mini mart stocking daily essentials, available to order online for store pickup.",
            ...(settings?.phone ? { telephone: settings.phone } : {}),
            ...(settings?.email ? { email: settings.email } : {}),
            currenciesAccepted: "PHP",
            paymentAccepted: "Cash",
          }),
        },
      ],
    };
  },
  component: Home,
});

function Home() {
  const { data } = useSuspenseQuery(storefrontQuery);

  return (
    <StoreShell storeName={data.settings?.store_name}>
      <h1 className="sr-only">Order groceries from De Silva Mini Mart</h1>
      <ServiceNotice variant="full" />
      <ProductMenu
        initialProducts={data.products}
        initialTotal={data.total}
        categories={data.categories}
      />
    </StoreShell>
  );
}
