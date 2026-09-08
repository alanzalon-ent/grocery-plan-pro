import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type CatalogRow = {
  id: string;
  name: string;
  slug: string;
  category_id: string | null;
  image_url: string | null;
  unit?: string | null;
  stock_qty?: number | null;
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
  unit: string | null;
  stock_qty: number | null;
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
    unit: row.unit ?? null,
    stock_qty: row.stock_qty ?? null,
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
  display_no: number | null;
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

export const CATALOG_PAGE_SIZE = 500;

const searchSchema = z.object({
  search: z.string().trim().max(80).optional().default(""),
  category: z.string().uuid().optional().or(z.literal("")).default(""),
  limit: z.number().int().min(1).max(CATALOG_PAGE_SIZE).optional().default(CATALOG_PAGE_SIZE),
  offset: z.number().int().min(0).max(100000).optional().default(0),
});

export type CatalogSearchInput = z.input<typeof searchSchema>;

type CatalogPagePayload = { items: CatalogRow[]; total: number };

function rpcArgs(data: z.infer<typeof searchSchema>) {
  return {
    p_search: data.search || undefined,
    p_category: data.category || undefined,
    p_limit: data.limit,
    p_offset: data.offset,
  } as never;
}

/** Store settings, categories and the FIRST page of products only. */
export const getStorefront = createServerFn({ method: "GET" }).handler(async () => {
  const { getPublicClient } = await import("./supabase-public.server");
  const supabase = getPublicClient();

  const [settingsRes, categoriesRes, catalogRes] = await Promise.all([
    supabase.rpc("get_public_store_settings"),
    supabase.from("categories").select("id, name, slug, sort_order").order("sort_order"),
    supabase.rpc("get_catalog_page", {
      p_limit: CATALOG_PAGE_SIZE,
      p_offset: 0,
    } as never),
  ]);

  const page = (catalogRes.data ?? { items: [], total: 0 }) as unknown as CatalogPagePayload;

  return {
    settings: (settingsRes.data ?? null) as PublicSettings | null,
    categories: (categoriesRes.data ?? []) as PublicCategory[],
    products: (page.items ?? []).map(toProduct),
    total: page.total ?? 0,
  };
});

/** Public (signed-out) paged catalog search — regular pricing only. */
export const searchCatalog = createServerFn({ method: "GET" })
  .inputValidator((data: CatalogSearchInput) => searchSchema.parse(data ?? {}))
  .handler(async ({ data }) => {
    const { getPublicClient } = await import("./supabase-public.server");
    const supabase = getPublicClient();
    const { data: res } = await supabase.rpc("get_catalog_page", rpcArgs(data));
    const page = (res ?? { items: [], total: 0 }) as unknown as CatalogPagePayload;
    return { products: (page.items ?? []).map(toProduct), total: page.total ?? 0, store: null };
  });

/**
 * Paged catalog for the signed-in customer. The server (get_catalog_page +
 * has_sakada) decides whether wholesale SAKADA pricing applies — never the client.
 */
export const searchMyCatalog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: CatalogSearchInput) => searchSchema.parse(data ?? {}))
  .handler(async ({ data, context }) => {
    const [catalogRes, storeRes] = await Promise.all([
      context.supabase.rpc("get_catalog_page", rpcArgs(data)),
      context.supabase.rpc("my_store"),
    ]);
    const page = (catalogRes.data ?? { items: [], total: 0 }) as unknown as CatalogPagePayload;
    const store = (storeRes.data ?? null) as {
      store_name: string;
      sakada_status: "pending" | "approved" | "rejected" | "suspended";
    } | null;
    return { products: (page.items ?? []).map(toProduct), total: page.total ?? 0, store };
  });

const idsSchema = z.object({ ids: z.array(z.string().uuid()).max(200) });

/** Refresh prices/stock for the basket only (never the whole catalog). */
export const priceCartLines = createServerFn({ method: "POST" })
  .inputValidator((data: { ids: string[] }) => idsSchema.parse(data))
  .handler(async ({ data }) => {
    if (data.ids.length === 0) return { products: [] as PublicProduct[] };
    const { getPublicClient } = await import("./supabase-public.server");
    const supabase = getPublicClient();
    const { data: rows } = await supabase.rpc("price_products", { p_ids: data.ids } as never);
    return { products: ((rows ?? []) as unknown as CatalogRow[]).map(toProduct) };
  });

export const priceMyCartLines = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { ids: string[] }) => idsSchema.parse(data))
  .handler(async ({ data, context }) => {
    if (data.ids.length === 0) return { products: [] as PublicProduct[], store: null };
    const [rowsRes, storeRes] = await Promise.all([
      context.supabase.rpc("price_products", { p_ids: data.ids } as never),
      context.supabase.rpc("my_store"),
    ]);
    return {
      products: ((rowsRes.data ?? []) as unknown as CatalogRow[]).map(toProduct),
      store: (storeRes.data ?? null) as {
        store_name: string;
        sakada_status: "pending" | "approved" | "rejected" | "suspended";
      } | null,
    };
  });

type ProductDetailPayload = {
  product: (CatalogRow & { description?: string | null }) | null;
  related: CatalogRow[];
};

export const getProductBySlug = createServerFn({ method: "GET" })
  .inputValidator((data: { slug: string }) => z.object({ slug: z.string().min(1) }).parse(data))
  .handler(async ({ data }) => {
    const { getPublicClient } = await import("./supabase-public.server");
    const supabase = getPublicClient();
    const { data: res } = await supabase.rpc("get_product_detail", { p_slug: data.slug } as never);
    const payload = (res ?? { product: null, related: [] }) as unknown as ProductDetailPayload;
    return {
      product: payload.product ? toProduct(payload.product) : null,
      description: payload.product?.description ?? null,
      related: (payload.related ?? []).map(toProduct),
    };
  });

export const getMyProductBySlug = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { slug: string }) => z.object({ slug: z.string().min(1) }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: res } = await context.supabase.rpc("get_product_detail", {
      p_slug: data.slug,
    } as never);
    const payload = (res ?? { product: null, related: [] }) as unknown as ProductDetailPayload;
    return {
      product: payload.product ? toProduct(payload.product) : null,
      description: payload.product?.description ?? null,
      related: (payload.related ?? []).map(toProduct),
    };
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

      if (message.includes("INSUFFICIENT_STOCK")) {
        const [, name, left] = message.split("INSUFFICIENT_STOCK:")[1]?.split(":") ?? [];
        const parts = message.split("INSUFFICIENT_STOCK:")[1]?.split(":") ?? [];
        const itemName = parts[0] ?? name ?? "An item";
        const remaining = parts[1] ?? left ?? "0";
        return {
          ok: false as const,
          error: `Only ${remaining} left of ${itemName}. Please lower the quantity and try again.`,
        };
      }
      if (message.includes("OUT_OF_STOCK")) {
        const itemName = message.split("OUT_OF_STOCK:")[1]?.split(":")[0] ?? "An item";
        return {
          ok: false as const,
          error: `${itemName} just went out of stock. Please remove it from your basket.`,
        };
      }
      if (message.includes("UNAVAILABLE_ITEM")) {
        return {
          ok: false as const,
          error: "One of the items is no longer available. Please review your basket.",
        };
      }
      if (message.includes("EMPTY_CART")) {
        return { ok: false as const, error: "Your cart is empty." };
      }
      if (message.includes("REAUTH_REQUIRED")) {
        return {
          ok: false as const,
          error: "Please sign in with your password again to keep ordering.",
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
