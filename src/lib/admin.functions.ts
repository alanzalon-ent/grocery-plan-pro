import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

type Ctx = { supabase: any; userId: string };

async function assertAdmin(context: Ctx) {
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error || !data) throw new Error("Forbidden");
}

export const getAdminSession = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Grants/revokes the admin role based on the allowlist + confirmed email.
    const { data: claimed } = await context.supabase.rpc("claim_admin_access");
    if (typeof claimed === "boolean") {
      return { isAdmin: claimed, userId: context.userId };
    }
    const { data } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    return { isAdmin: Boolean(data), userId: context.userId };
  });

export const getDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as Ctx);
    const supabase = context.supabase;

    const [orders, products, settings] = await Promise.all([
      supabase
        .from("orders")
        .select("id, order_number, customer_name, mobile, total_cents, status, created_at")
        .order("created_at", { ascending: false })
        .limit(200),
      supabase.from("products").select("id, name, sku, stock_qty, is_active"),
      supabase.from("store_settings").select("low_stock_threshold").maybeSingle(),
    ]);

    const rows = orders.data ?? [];
    const threshold = settings.data?.low_stock_threshold ?? 5;
    const productRows = products.data ?? [];
    const count = (status: string) => rows.filter((o: any) => o.status === status).length;

    return {
      stats: {
        totalOrders: rows.length,
        pending: count("pending"),
        confirmed: count("confirmed"),
        preparing: count("preparing"),
        ready: count("ready"),
        completed: count("completed"),
        cancelled: count("cancelled"),
        totalProducts: productRows.length,
        lowStock: productRows.filter((p: any) => p.is_active && p.stock_qty <= threshold).length,
      },
      recentOrders: rows.slice(0, 8),
    };
  });

export const listOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as Ctx);
    const { data } = await context.supabase
      .from("orders")
      .select(
        "id, order_number, customer_name, mobile, email, notes, total_cents, status, fulfillment_method, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(500);
    return { orders: data ?? [] };
  });

export const getOrderDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { id: string }) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const [order, items, history] = await Promise.all([
      context.supabase
        .from("orders")
        .select(
          "id, order_number, customer_name, mobile, email, notes, subtotal_cents, total_cents, status, fulfillment_method, created_at, cancelled_at",
        )
        .eq("id", data.id)
        .maybeSingle(),
      context.supabase
        .from("order_items")
        .select("product_name, sku, unit, quantity, unit_price_cents, line_total_cents")
        .eq("order_id", data.id),
      context.supabase
        .from("order_status_history")
        .select("status, note, created_at")
        .eq("order_id", data.id)
        .order("created_at"),
    ]);
    return { order: order.data, items: items.data ?? [], history: history.data ?? [] };
  });

export const setOrderStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { id: string; status: string; note?: string }) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(["confirmed", "preparing", "ready", "completed"]),
        note: z.string().max(300).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { error } = await context.supabase.rpc("admin_change_order_status", {
      p_order_id: data.id,
      p_next: data.status,
      p_note: data.note ?? "",
    });
    if (error) {
      if (error.message?.includes("INVALID_TRANSITION")) {
        return { ok: false as const, error: "That status change is not allowed from the current status." };
      }
      console.error("status change failed", error);
      return { ok: false as const, error: "Could not update the order status." };
    }
    return { ok: true as const };
  });

export const cancelOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { id: string; note?: string }) =>
    z.object({ id: z.string().uuid(), note: z.string().max(300).optional() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { error } = await context.supabase.rpc("admin_cancel_order", {
      p_order_id: data.id,
      p_note: data.note ?? "",
    });
    if (error) {
      if (error.message?.includes("NOT_CANCELLABLE")) {
        return { ok: false as const, error: "This order can no longer be cancelled." };
      }
      console.error("cancel failed", error);
      return { ok: false as const, error: "Could not cancel this order." };
    }
    return { ok: true as const };
  });

export const listCatalog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as Ctx);
    const [products, categories, settings] = await Promise.all([
      context.supabase
        .from("products")
        .select(
          "id, name, slug, sku, barcode, category_id, description, price_cents, cost_price_cents, stock_qty, unit, image_url, is_active",
        )
        .order("name"),
      context.supabase.from("categories").select("id, name, slug, sort_order, is_active").order("sort_order"),
      context.supabase.from("store_settings").select("low_stock_threshold").maybeSingle(),
    ]);
    return {
      products: products.data ?? [],
      categories: categories.data ?? [],
      lowStockThreshold: settings.data?.low_stock_threshold ?? 5,
    };
  });

const productSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(120),
  sku: z.string().trim().min(1).max(60),
  barcode: z.string().trim().max(60).optional().or(z.literal("")),
  category_id: z.string().uuid().nullable().optional(),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
  price_cents: z.number().int().min(0),
  cost_price_cents: z.number().int().min(0),
  stock_qty: z.number().int().min(0),
  unit: z.string().trim().min(1).max(20),
  image_url: z.string().trim().max(500).optional().or(z.literal("")),
  is_active: z.boolean(),
});

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60);
}

export const saveProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: z.infer<typeof productSchema>) => productSchema.parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const payload = {
      name: data.name,
      sku: data.sku,
      barcode: data.barcode || null,
      category_id: data.category_id ?? null,
      description: data.description || null,
      price_cents: data.price_cents,
      cost_price_cents: data.cost_price_cents,
      stock_qty: data.stock_qty,
      unit: data.unit,
      image_url: data.image_url || null,
      is_active: data.is_active,
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      const { error } = await context.supabase.from("products").update(payload).eq("id", data.id);
      if (error) return { ok: false as const, error: error.message };
      return { ok: true as const };
    }

    const slug = `${slugify(data.name)}-${data.sku.toLowerCase()}`.slice(0, 70);
    const { error } = await context.supabase.from("products").insert({ ...payload, slug });
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });

export const saveCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: { id?: string; name: string; sort_order: number; is_active: boolean }) =>
      z
        .object({
          id: z.string().uuid().optional(),
          name: z.string().trim().min(2).max(60),
          sort_order: z.number().int().min(0).max(999),
          is_active: z.boolean(),
        })
        .parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    if (data.id) {
      const { error } = await context.supabase
        .from("categories")
        .update({ name: data.name, sort_order: data.sort_order, is_active: data.is_active })
        .eq("id", data.id);
      if (error) return { ok: false as const, error: error.message };
      return { ok: true as const };
    }
    const { error } = await context.supabase.from("categories").insert({
      name: data.name,
      slug: slugify(data.name),
      sort_order: data.sort_order,
      is_active: data.is_active,
    });
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });

export const deleteCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { id: string }) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { count } = await context.supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("category_id", data.id);
    if ((count ?? 0) > 0) {
      return { ok: false as const, error: "This category still has products assigned to it." };
    }
    const { error } = await context.supabase.from("categories").delete().eq("id", data.id);
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });

export const adjustStock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { product_id: string; change: number; note?: string }) =>
    z
      .object({
        product_id: z.string().uuid(),
        change: z.number().int().min(-9999).max(9999).refine((n) => n !== 0, "Enter a non-zero amount"),
        note: z.string().max(200).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { error } = await context.supabase.rpc("admin_adjust_stock", {
      p_product_id: data.product_id,
      p_change: data.change,
      p_note: data.note ?? "",
    });
    if (error) {
      return { ok: false as const, error: "That adjustment would put stock below zero." };
    }
    return { ok: true as const };
  });

export const listAdjustments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as Ctx);
    const { data } = await context.supabase
      .from("inventory_adjustments")
      .select("id, change_qty, reason, note, created_at, products(name, sku)")
      .order("created_at", { ascending: false })
      .limit(100);
    return { adjustments: data ?? [] };
  });

export const getSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as Ctx);
    const { data } = await context.supabase.from("store_settings").select("*").maybeSingle();
    return { settings: data };
  });

export const saveSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: {
      store_name: string;
      logo_url?: string;
      description?: string;
      phone?: string;
      email?: string;
      pickup_instructions?: string;
      currency: string;
      low_stock_threshold: number;
    }) =>
      z
        .object({
          store_name: z.string().trim().min(2).max(80),
          logo_url: z.string().trim().max(500).optional().or(z.literal("")),
          description: z.string().trim().max(300).optional().or(z.literal("")),
          phone: z.string().trim().max(40).optional().or(z.literal("")),
          email: z.string().trim().max(120).optional().or(z.literal("")),
          pickup_instructions: z.string().trim().max(500).optional().or(z.literal("")),
          currency: z.string().trim().min(3).max(5),
          low_stock_threshold: z.number().int().min(0).max(999),
        })
        .parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { error } = await context.supabase
      .from("store_settings")
      .update({
        store_name: data.store_name,
        logo_url: data.logo_url || null,
        description: data.description || null,
        phone: data.phone || null,
        email: data.email || null,
        pickup_instructions: data.pickup_instructions || null,
        currency: data.currency,
        low_stock_threshold: data.low_stock_threshold,
        updated_at: new Date().toISOString(),
      })
      .eq("id", true);
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });

const importRowSchema = z.object({
  row: z.number().int(),
  sku: z.string().trim().min(1),
  barcode: z.string().trim().optional().default(""),
  name: z.string().trim().min(1),
  description: z.string().trim().optional().default(""),
  category: z.string().trim().optional().default(""),
  price: z.number().min(0),
  cost_price: z.number().min(0),
  stock: z.number().int().min(0),
  unit: z.string().trim().min(1),
  active: z.boolean(),
});

export const importProducts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { rows: z.infer<typeof importRowSchema>[] }) =>
    z.object({ rows: z.array(importRowSchema).min(1).max(2000) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const supabase = context.supabase;

    const { data: categories } = await supabase.from("categories").select("id, name, slug");
    const catMap = new Map<string, string>(
      (categories ?? []).map((c: any) => [c.name.toLowerCase(), c.id]),
    );

    let imported = 0;
    let updated = 0;
    const failed: Array<{ row: number; message: string }> = [];

    for (const row of data.rows) {
      let categoryId: string | null = null;
      if (row.category) {
        const key = row.category.toLowerCase();
        if (!catMap.has(key)) {
          const { data: created, error: catError } = await supabase
            .from("categories")
            .insert({ name: row.category, slug: slugify(row.category), sort_order: 99 })
            .select("id")
            .maybeSingle();
          if (catError || !created) {
            failed.push({ row: row.row, message: "Could not create category" });
            continue;
          }
          catMap.set(key, created.id);
        }
        categoryId = catMap.get(key) ?? null;
      }

      const payload = {
        name: row.name,
        sku: row.sku,
        barcode: row.barcode || null,
        category_id: categoryId,
        description: row.description || null,
        price_cents: Math.round(row.price * 100),
        cost_price_cents: Math.round(row.cost_price * 100),
        stock_qty: row.stock,
        unit: row.unit,
        is_active: row.active,
        updated_at: new Date().toISOString(),
      };

      const { data: existing } = await supabase
        .from("products")
        .select("id, stock_qty")
        .eq("sku", row.sku)
        .maybeSingle();

      if (existing) {
        const { error } = await supabase.from("products").update(payload).eq("id", existing.id);
        if (error) {
          failed.push({ row: row.row, message: error.message });
          continue;
        }
        const delta = row.stock - existing.stock_qty;
        if (delta !== 0) {
          await supabase.from("inventory_adjustments").insert({
            product_id: existing.id,
            change_qty: delta,
            reason: "import",
            created_by: context.userId,
            note: "CSV import",
          });
        }
        updated += 1;
      } else {
        const slug = `${slugify(row.name)}-${row.sku.toLowerCase()}`.slice(0, 70);
        const { data: created, error } = await supabase
          .from("products")
          .insert({ ...payload, slug })
          .select("id")
          .maybeSingle();
        if (error || !created) {
          failed.push({ row: row.row, message: error?.message ?? "Insert failed" });
          continue;
        }
        if (row.stock > 0) {
          await supabase.from("inventory_adjustments").insert({
            product_id: created.id,
            change_qty: row.stock,
            reason: "import",
            created_by: context.userId,
            note: "CSV import",
          });
        }
        imported += 1;
      }
    }

    return { imported, updated, failed };
  });

export type AllowlistEntry = {
  id: string;
  email: string;
  is_active: boolean;
  created_at: string;
  has_account: boolean;
  email_confirmed: boolean;
  is_admin: boolean;
  is_self: boolean;
};

export const listAdminAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as Ctx);
    const { data } = await context.supabase.rpc("admin_list_allowlist");
    const entries: AllowlistEntry[] = (data ?? []) as unknown as AllowlistEntry[];
    return { entries };
  });

export const addAdminAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { email: string }) =>
    z.object({ email: z.string().trim().email().max(160) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { error } = await context.supabase.rpc("admin_add_allowlisted_email", {
      p_email: data.email,
    });
    if (error) return { ok: false as const, error: "Could not add that email." };
    return { ok: true as const };
  });

export const setAdminAccessActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { id: string; active: boolean }) =>
    z.object({ id: z.string().uuid(), active: z.boolean() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { error } = await context.supabase.rpc("admin_set_allowlist_active", {
      p_id: data.id,
      p_active: data.active,
    });
    if (error) {
      return {
        ok: false as const,
        error: error.message?.includes("CANNOT_MODIFY_SELF")
          ? "You cannot change your own admin access."
          : "Could not update admin access.",
      };
    }
    return { ok: true as const };
  });

export const removeAdminAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { id: string }) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { error } = await context.supabase.rpc("admin_remove_allowlisted_email", {
      p_id: data.id,
    });
    if (error) {
      return {
        ok: false as const,
        error: error.message?.includes("CANNOT_MODIFY_SELF")
          ? "You cannot remove your own admin access."
          : "Could not remove that email.",
      };
    }
    return { ok: true as const };
  });
