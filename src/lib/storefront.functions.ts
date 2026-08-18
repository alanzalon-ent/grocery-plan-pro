import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type CatalogRow = {
  id: string;
  name: string;
  slug: string;
  category_id: string | null;
  image_url: string | null;
  regular_price_cents: number;
  effective_price_cents: number;
  is_sakada_price: boolean;
};

export type PublicProduct = {
  id: string;
  name: string;
  slug: string;
  price_cents: number;
  regular_price_cents: number;
  is_sakada_price: boolean;
  image_url: string | null;
  category_id: string | null;
};

function toProduct(row: CatalogRow): PublicProduct {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    price_cents: row.effective_price_cents,
    regular_price_cents: row.regular_price_cents ?? row.effective_price_cents,
    is_sakada_price: Boolean(row.is_sakada_price),
    image_url: row.image_url,
    category_id: row.category_id,
  };
}


export type PublicCategory = {
  id: string;
  name: string;
  slug: string;
  sort_order: number;
};

export type PublicSettings = {
  store_name: string;
  logo_url: string | null;
  description: string | null;
  phone: string | null;
  email: string | null;
  pickup_instructions: string | null;
  currency: string;
};

export type PublicOrder = {
  order_number: string;
  status: string;
  customer_name: string;
  notes: string | null;
  fulfillment_method: string;
  subtotal_cents: number;
  total_cents: number;
  created_at: string;
  items: Array<{
    product_name: string;
    unit: string | null;
    quantity: number;
    unit_price_cents: number;
    line_total_cents: number;
  }>;
};

export const getStorefront = createServerFn({ method: "GET" }).handler(async () => {
  const { getPublicClient } = await import("./supabase-public.server");
  const supabase = getPublicClient();

  const [settingsRes, categoriesRes, catalogRes] = await Promise.all([
    supabase.rpc("get_public_store_settings"),
    supabase.from("categories").select("id, name, slug, sort_order").order("sort_order"),
    supabase.rpc("get_catalog", { p_slug: undefined as unknown as string }),
  ]);

  const rows = (catalogRes.data ?? []) as unknown as CatalogRow[];

  return {
    settings: (settingsRes.data ?? null) as PublicSettings | null,
    categories: (categoriesRes.data ?? []) as PublicCategory[],
    products: rows.map(toProduct),
  };
});

export const getProductBySlug = createServerFn({ method: "GET" })
  .inputValidator((data: { slug: string }) => z.object({ slug: z.string().min(1) }).parse(data))
  .handler(async ({ data }) => {
    const { getPublicClient } = await import("./supabase-public.server");
    const supabase = getPublicClient();

    const { data: all } = await supabase.rpc("get_catalog", {
      p_slug: undefined as unknown as string,
    });
    const products = ((all ?? []) as unknown as CatalogRow[]).map(toProduct);
    const product = products.find((p) => p.slug === data.slug) ?? null;

    if (!product) return { product: null, related: [] as PublicProduct[] };

    const related = products
      .filter((p) => p.category_id === product.category_id && p.id !== product.id)
      .slice(0, 4);

    return { product, related };
  });


/**
 * Catalog for the signed-in customer. The server (get_catalog + has_sakada)
 * decides whether wholesale SAKADA pricing applies — never the client.
 */
export const getMyCatalog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [catalogRes, storeRes] = await Promise.all([
      context.supabase.rpc("get_catalog", { p_slug: undefined as unknown as string }),
      context.supabase.rpc("my_store"),
    ]);
    const rows = (catalogRes.data ?? []) as unknown as CatalogRow[];
    const store = (storeRes.data ?? null) as {
      store_name: string;
      sakada_status: "pending" | "approved" | "rejected" | "suspended";
    } | null;
    return { products: rows.map(toProduct), store };
  });

const placeOrderSchema = z.object({
  customer_name: z.string().trim().min(2).max(80),
  mobile: z
    .string()
    .trim()
    .regex(/^(\+?63|0)?9\d{9}$/, "Enter a valid PH mobile number"),
  email: z.string().trim().email().max(120).optional().or(z.literal("")),
  notes: z.string().trim().max(400).optional().or(z.literal("")),
  idempotency_key: z.string().min(8).max(64),
  items: z
    .array(
      z.object({
        product_id: z.string().uuid(),
        quantity: z.number().int().min(1).max(999),
      }),
    )
    .min(1)
    .max(60),
});

export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;

export const placeOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: PlaceOrderInput) => placeOrderSchema.parse(data))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase;


    const { data: result, error } = await supabase.rpc("place_order", {
      p_customer_name: data.customer_name,
      p_mobile: data.mobile,
      p_email: data.email || "",
      p_notes: data.notes || "",
      p_items: data.items,
      p_idempotency_key: data.idempotency_key,
    });

    if (error) {
      const message = error.message ?? "";
      if (message.includes("UNAVAILABLE_ITEM")) {
        return {
          ok: false as const,
          error: "One of the items just went out of stock. Please review your cart.",
        };
      }
      if (message.includes("EMPTY_CART")) {
        return { ok: false as const, error: "Your cart is empty." };
      }
      if (message.includes("REAUTH_REQUIRED")) {
        return {
          ok: false as const,
          error: "Please verify your mobile number again to keep ordering.",
        };
      }
      if (message.includes("AUTH_REQUIRED")) {
        return { ok: false as const, error: "Sign in to continue your order." };
      }

      console.error("place_order failed", error);
      return { ok: false as const, error: "We could not place your order. Please try again." };
    }

    const payload = result as { order_number: string; access_token: string };
    return { ok: true as const, ...payload };
  });

export const getOrderByToken = createServerFn({ method: "GET" })
  .inputValidator((data: { orderNumber: string; token: string }) =>
    z.object({ orderNumber: z.string().min(4).max(40), token: z.string().min(16).max(200) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { getPublicClient } = await import("./supabase-public.server");
    const supabase = getPublicClient();
    const { data: order } = await supabase.rpc("get_order_by_token", {
      p_order_number: data.orderNumber,
      p_token: data.token,
    });
    return { order: (order ?? null) as PublicOrder | null };
  });

export const lookupOrder = createServerFn({ method: "POST" })
  .inputValidator((data: { orderNumber: string; mobile: string }) =>
    z
      .object({
        orderNumber: z.string().trim().min(4).max(40),
        mobile: z.string().trim().min(7).max(20),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { getPublicClient } = await import("./supabase-public.server");
    const supabase = getPublicClient();
    const { data: order } = await supabase.rpc("lookup_order", {
      p_order_number: data.orderNumber,
      p_mobile: data.mobile,
    });
    if (!order) {
      return {
        order: null,
        error: "We could not find an order with that order number and mobile number.",
      };
    }
    return { order: order as PublicOrder, error: null };
  });
