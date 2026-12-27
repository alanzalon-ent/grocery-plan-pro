import * as React from "react";
import { SITE_URL } from "@/lib/brand";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, Leaf, Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { productQuery, storefrontQuery } from "@/lib/storefront-query";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/lib/use-session";
import { getMyProductBySlug } from "@/lib/storefront.functions";
import { StoreShell } from "@/components/store/StoreShell";
import { ProductCard } from "@/components/store/ProductCard";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatPeso } from "@/lib/format";
import { useCart } from "@/lib/cart";

export const Route = createFileRoute("/product/$slug")({
  loader: async ({ context, params }) => {
    const result = await context.queryClient.ensureQueryData(productQuery(params.slug));
    if (!result.product) throw notFound();
    void context.queryClient.ensureQueryData(storefrontQuery);
    return result;
  },
  head: ({ params, loaderData }) => {
    const product = loaderData?.product;
    const name = product?.name ?? "Product";
    const description = `Reserve ${name} at De Silva Mini Mart and pick it up in store.`;

    const url = `${SITE_URL}/product/${params.slug}`;
    return {
      meta: [
        { title: `${name} | De Silva Mini Mart` },
        { name: "description", content: description.slice(0, 155) },
        { property: "og:title", content: `${name} | De Silva Mini Mart` },
        { property: "og:description", content: description.slice(0, 155) },
        { property: "og:type", content: "product" },
        { property: "og:url", content: url },
        ...(product?.image_url
          ? [
              { property: "og:image", content: product.image_url },
              { name: "twitter:image", content: product.image_url },
            ]
          : []),
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: product
        ? [
            {
              type: "application/ld+json",
              children: JSON.stringify({
                "@context": "https://schema.org",
                "@type": "Product",
                name: product.name,
                description: description.slice(0, 300),
                ...(product.image_url ? { image: product.image_url } : {}),
                brand: { "@type": "Brand", name: "De Silva Mini Mart" },
                offers: {
                  "@type": "Offer",
                  url,
                  priceCurrency: "PHP",
                  price: (product.price_cents / 100).toFixed(2),
                  availability: "https://schema.org/InStock",

                  availableDeliveryMethod: "https://schema.org/OnSitePickup",
                },
              }),
            },
          ]
        : [],
    };
  },
  component: ProductPage,
  notFoundComponent: () => (
    <StoreShell>
      <div className="mx-auto max-w-3xl px-4 py-24 text-center">
        <h1 className="text-2xl font-700">Product not found</h1>
        <p className="mt-2 text-muted-foreground">This item may no longer be on the shelves.</p>
        <Button asChild className="mt-6">
          <Link to="/shop" search={{ q: "", category: "", sort: "name" }}>
            Back to shop
          </Link>
        </Button>
      </div>
    </StoreShell>
  ),
});

function ProductPage() {
  const { slug } = Route.useParams();
  const { data } = useSuspenseQuery(productQuery(slug));
  const { data: store } = useSuspenseQuery(storefrontQuery);
  const { add } = useCart();
  const [qty, setQty] = React.useState(1);

  const { user } = useSession();
  // Signed-in shoppers get SAKADA-aware pricing for this one product only.
  const { data: mine } = useQuery({
    queryKey: ["my-product", user?.id ?? "anon", slug],
    queryFn: () => getMyProductBySlug({ data: { slug } }),
    enabled: Boolean(user),
    staleTime: 30_000,
  });
  const product = mine?.product ?? data.product!;
  const related = mine?.related ?? data.related;
  const tracked = typeof product.stock_qty === "number";
  const maxQty = tracked ? Math.min(product.stock_qty ?? 0, 999) : 999;
  const out = tracked && (product.stock_qty ?? 0) <= 0;
  const category = store.categories.find((c) => c.id === product.category_id);

  return (
    <StoreShell
      storeName={store.settings?.store_name}
      phone={store.settings?.phone}
      email={store.settings?.email}
      pickupInstructions={store.settings?.pickup_instructions}
    >
      <div className="mx-auto max-w-6xl px-4 py-8">
        <Link
          to="/shop"
          search={{ q: "", category: category?.slug ?? "", sort: "name" }}
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Back to {category?.name ?? "shop"}
        </Link>

        <div className="mt-6 grid gap-8 md:grid-cols-2">
          <div className="aspect-square overflow-hidden rounded-3xl border border-border bg-secondary">
            {product.image_url ? (
              <img src={product.image_url} alt={product.name} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-secondary-foreground/40">
                <Leaf className="size-20" />
              </div>
            )}
          </div>

          <div>
            {category && <Badge variant="secondary">{category.name}</Badge>}
            <h1 className="mt-3 text-3xl font-700 text-primary">{product.name}</h1>
            {product.is_sakada_price && (
              <p className="mt-2 text-sm font-medium text-highlight">SAKADA wholesale price</p>
            )}
            <p className="mt-5 flex items-baseline gap-2 font-display text-3xl font-700">
              {product.is_sakada_price && (
                <span className="text-lg text-muted-foreground line-through">
                  {formatPeso(product.regular_price_cents)}
                </span>
              )}
              {formatPeso(product.price_cents)}
            </p>



            <div className="mt-7 flex flex-wrap items-center gap-3">
              <div className="flex items-center rounded-full border border-border">
                <Button
                  variant="ghost"
                  size="icon"
                  className="rounded-full"
                  aria-label="Decrease quantity"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                >
                  <Minus className="size-4" />
                </Button>
                <span className="w-10 text-center text-sm font-medium">{qty}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="rounded-full"
                  aria-label="Increase quantity"
                  onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
                >
                  <Plus className="size-4" />
                </Button>
              </div>
              <Button
                size="lg"
                className="rounded-full"
                disabled={out}
                onClick={() => {
                  add(
                    {
                      product_id: product.id,
                      slug: product.slug,
                      name: product.name,
                      price_cents: product.price_cents,
                      image_url: product.image_url,
                      regular_price_cents: product.regular_price_cents,
                      is_sakada_price: product.is_sakada_price,
                      stock_qty: product.stock_qty,

                    },
                    qty,
                  );
                  toast.success(`${product.name} added to your basket`);
                }}
              >
                Add to basket
              </Button>
              <Button asChild size="lg" variant="outline" className="rounded-full">
                <Link to="/cart">View basket</Link>
              </Button>
            </div>
          </div>
        </div>

        {data.related.length > 0 && (
          <section className="mt-16">
            <h2 className="text-2xl font-700">You might also need</h2>
            <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {data.related.map((item) => (
                <ProductCard key={item.id} product={item} />
              ))}
            </div>
          </section>
        )}
      </div>
    </StoreShell>
  );
}
