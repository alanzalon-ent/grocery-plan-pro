import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

type Ctx = { supabase: any; userId: string };

async function currentRole(context: Ctx): Promise<"admin" | "staff" | "customer"> {
  const { data } = await context.supabase.rpc("my_role");
  const role = typeof data === "string" ? data : "customer";
  return role === "admin" || role === "staff" ? role : "customer";
}

async function assertAdmin(context: Ctx) {
  if ((await currentRole(context)) !== "admin") throw new Error("Forbidden");
}

/** Staff-level operations: allowed for staff AND admins. */
async function assertStaff(context: Ctx) {
  const role = await currentRole(context);
  if (role !== "admin" && role !== "staff") throw new Error("Forbidden");
}

export const getAdminSession = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Grants/revokes the admin role based on the allowlist + confirmed email.
    await context.supabase.rpc("claim_admin_access");
    const role = await currentRole(context as Ctx);
    return {
      role,
      isAdmin: role === "admin",
      isStaff: role === "staff" || role === "admin",
      userId: context.userId,
    };
  });

export const getDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as Ctx);
    const supabase = context.supabase;

    const [orders, products] = await Promise.all([
      supabase
        .from("orders")
        .select("id, order_number, display_no, customer_name, mobile, total_cents, status, pricing_mode, store_name_snapshot, created_at")
        .order("created_at", { ascending: false })
        .limit(200),
      supabase.from("products").select("id, is_active"),
    ]);

    const rows = orders.data ?? [];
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
      },
      recentOrders: rows.slice(0, 8),
    };
  });

export const listOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertStaff(context as Ctx);
    const { data, error } = await context.supabase
      .from("orders")
      .select(
        "id, order_number, display_no, customer_name, mobile, email, notes, total_cents, status, fulfillment_method, pricing_mode, store_name_snapshot, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(500);
    // Never swallow a read failure: an empty board must mean "no orders",
    // not "the query was rejected".
    if (error) throw new Error(`Could not load orders: ${error.message}`);
    return { orders: data ?? [] };
  });

export const getOrderDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { id: string }) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertStaff(context as Ctx);
    const [order, items, history] = await Promise.all([
      context.supabase
        .from("orders")
        .select(
          "id, order_number, display_no, customer_name, mobile, email, notes, subtotal_cents, total_cents, status, fulfillment_method, pricing_mode, store_name_snapshot, created_at, cancelled_at",
        )
        .eq("id", data.id)
        .maybeSingle(),
      context.supabase
        .from("order_items")
        .select("product_name, unit, quantity, unit_price_cents, line_total_cents")
        .eq("order_id", data.id),
      context.supabase
        .from("order_status_history")
        .select("status, note, created_at")
        .eq("order_id", data.id)
        .order("created_at"),
    ]);
    if (order.error) throw new Error(`Could not load this order: ${order.error.message}`);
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
    await assertStaff(context as Ctx);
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

export type AdminProduct = {
  id: string;
  name: string;
  slug: string;
  category_id: string | null;
  price_cents: number;
  sakada_price_cents: number | null;
  image_url: string | null;
  is_active: boolean;
  product_code: string | null;
  barcode: string | null;
  stock_qty: number | null;
  unit: string | null;
  description: string | null;
  updated_at?: string | null;
};

export const listCatalog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertStaff(context as Ctx);
    const [products, categories] = await Promise.all([
      context.supabase.rpc("admin_list_products"),
      context.supabase
        .from("categories")
        .select("id, name, slug, sort_order, is_active")
        .order("sort_order"),
    ]);
    return {
      products: ((products.data ?? []) as unknown as AdminProduct[]),
      categories: categories.data ?? [],
    };
  });

const productSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(120),
  category_id: z.string().uuid().nullable().optional(),
  price_cents: z.number().int().min(0),
  sakada_price_cents: z.number().int().min(0).nullable().optional(),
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
    await assertStaff(context as Ctx);
    const payload = {
      name: data.name,
      category_id: data.category_id ?? null,
      price_cents: data.price_cents,
      sakada_price_cents: data.sakada_price_cents ?? null,
      image_url: data.image_url || null,
      is_active: data.is_active,
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      const { error } = await context.supabase.from("products").update(payload).eq("id", data.id);
      if (error) return { ok: false as const, error: error.message };
      return { ok: true as const };
    }

    const slug = `${slugify(data.name)}-${Date.now().toString(36)}`.slice(0, 70);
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
    await assertStaff(context as Ctx);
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

export type AdminStore = {
  id: string;
  owner_id: string;
  store_name: string;
  store_address: string | null;
  contact_number: string | null;
  business_type: string | null;
  notes: string | null;
  sakada_status: "pending" | "approved" | "rejected" | "suspended";
  applied_at: string;
  reviewed_at: string | null;
  review_note: string | null;
  owner_name: string | null;
  owner_email: string | null;
  owner_mobile: string | null;
};

export const listStores = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertStaff(context as Ctx);
    const { data } = await context.supabase.rpc("admin_list_stores");
    return { stores: (data ?? []) as unknown as AdminStore[] };
  });

export const reviewStore = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { id: string; status: string; note?: string }) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(["pending", "approved", "rejected", "suspended"]),
        note: z.string().max(300).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context as Ctx);
    const { error } = await context.supabase.rpc("admin_review_store", {
      p_store_id: data.id,
      p_status: data.status as any,
      p_note: data.note ?? "",
    });
    if (error) return { ok: false as const, error: "Could not update that store." };
    return { ok: true as const };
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
        updated_at: new Date().toISOString(),
      })
      .eq("id", true);
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });

const importRowSchema = z.object({
  row: z.number().int(),
  product_code: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(120),
  price: z.number().min(0),
  sakada_price: z.number().min(0).nullable().optional(),
  barcode: z.string().trim().max(60).optional().default(""),
  category: z.string().trim().max(80).optional().default(""),
  stock: z.number().int().nullable().optional(),
  unit: z.string().trim().max(30).optional().default(""),
  image_url: z.string().trim().max(500).optional().default(""),
  description: z.string().trim().max(500).optional().default(""),
});

export const importProducts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: { rows: z.infer<typeof importRowSchema>[]; existing: "update" | "skip" }) =>
      z
        .object({
          rows: z.array(importRowSchema).min(1).max(5000),
          existing: z.enum(["update", "skip"]).default("update"),
        })
        .parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const supabase = context.supabase;

    const { data: categories } = await supabase.from("categories").select("id, name, slug");
    const catMap = new Map<string, string>(
      (categories ?? []).map((c: any) => [c.name.toLowerCase(), c.id]),
    );

    const { data: allProducts } = await supabase.rpc("admin_list_products");
    const byCode = new Map<string, string>();
    for (const p of ((allProducts ?? []) as unknown as AdminProduct[])) {
      if (p.product_code) byCode.set(p.product_code.trim().toLowerCase(), p.id);
    }

    let imported = 0;
    let updated = 0;
    let skipped = 0;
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
        category_id: categoryId,
        price_cents: Math.round(row.price * 100),
        sakada_price_cents:
          row.sakada_price === null || row.sakada_price === undefined
            ? null
            : Math.round(row.sakada_price * 100),
        image_url: row.image_url || null,
        product_code: row.product_code,
        barcode: row.barcode || null,
        stock_qty: row.stock === undefined ? null : row.stock,
        unit: row.unit || null,
        description: row.description || null,
        updated_at: new Date().toISOString(),
      };

      const existingId = byCode.get(row.product_code.trim().toLowerCase());

      if (existingId) {
        if (data.existing === "skip") {
          skipped += 1;
          continue;
        }
        const { error } = await supabase.from("products").update(payload).eq("id", existingId);
        if (error) {
          failed.push({ row: row.row, message: error.message });
          continue;
        }
        updated += 1;
      } else {
        const slug = `${slugify(row.name)}-${Date.now().toString(36)}`.slice(0, 70);
        const { data: created, error } = await supabase
          .from("products")
          .insert({ ...payload, slug, is_active: true })
          .select("id")
          .maybeSingle();
        if (error || !created) {
          failed.push({ row: row.row, message: error?.message ?? "Insert failed" });
          continue;
        }
        byCode.set(row.product_code.trim().toLowerCase(), created.id);
        imported += 1;
      }
    }

    return { imported, updated, skipped, failed };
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

export type DuplicateGroup = {
  normalized_name: string;
  count: number;
  items: Array<{
    id: string;
    name: string;
    product_code: string | null;
    barcode: string | null;
    price_cents: number;
    sakada_price_cents: number | null;
    stock_qty: number | null;
    is_active: boolean;
  }>;
};

/** Report only — nothing is deleted or merged automatically. */
export const listDuplicateProducts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as Ctx);
    const { data } = await context.supabase.rpc("admin_duplicate_products");
    return { groups: (data ?? []) as unknown as DuplicateGroup[] };
  });

export type DataQuality = {
  total_products: number;
  active_products: number;
  zero_price: number;
  missing_stock: number;
  out_of_stock: number;
  missing_code: number;
  duplicate_name_groups: number;
};

export const getDataQuality = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as Ctx);
    const { data } = await context.supabase.rpc("admin_data_quality");
    return (data ?? null) as unknown as DataQuality | null;
  });

export type StrongDuplicateGroup = {
  key: string;
  reason: "product_code" | "barcode_and_name";
  count: number;
  items: Array<{
    id: string;
    name: string;
    product_code: string | null;
    barcode: string | null;
    price_cents: number;
    sakada_price_cents: number | null;
    stock_qty: number | null;
    is_active: boolean;
    has_image: boolean;
    updated_at: string;
  }>;
};

/** Strong duplicates only: same product code, or same barcode + same normalized name. */
export const listStrongDuplicates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as Ctx);
    const { data, error } = await context.supabase.rpc("admin_strong_duplicates");
    if (error) throw new Error(error.message);
    return { groups: (data ?? []) as unknown as StrongDuplicateGroup[] };
  });

export const deleteProducts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { ids: string[] }) =>
    z.object({ ids: z.array(z.string().uuid()).min(1).max(500) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { data: result, error } = await context.supabase.rpc("admin_delete_products", {
      p_ids: data.ids,
    });
    if (error) return { ok: false as const, error: error.message, deleted: 0, failed: data.ids };
    const payload = (result ?? {}) as { deleted?: number; failed_ids?: string[] };
    return {
      ok: true as const,
      deleted: payload.deleted ?? 0,
      failed: payload.failed_ids ?? [],
    };
  });


export type AccountRow = {
  user_id: string;
  email: string | null;
  full_name: string | null;
  mobile: string | null;
  label: string;
  role: "admin" | "staff" | "customer";
  is_self: boolean;
  created_at: string;
};

export const listAccounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { search?: string }) =>
    z.object({ search: z.string().trim().max(80).optional() }).parse(data ?? {}),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const [accounts, log] = await Promise.all([
      context.supabase.rpc("admin_list_accounts", { p_search: data.search ?? "" }),
      context.supabase.rpc("admin_role_changes"),
    ]);
    return {
      accounts: (accounts.data ?? []) as unknown as AccountRow[],
      changes: (log.data ?? []) as unknown as Array<{
        id: string;
        target_email: string | null;
        previous_role: string;
        new_role: string;
        created_at: string;
        changed_by_email: string | null;
      }>,
    };
  });

export const setUserRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { userId: string; role: string }) =>
    z
      .object({ userId: z.string().uuid(), role: z.enum(["customer", "staff", "admin"]) })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { error } = await context.supabase.rpc("admin_set_user_role", {
      p_user_id: data.userId,
      p_role: data.role,
    });
    if (error) {
      const msg = error.message ?? "";
      if (msg.includes("CANNOT_MODIFY_SELF")) {
        return { ok: false as const, error: "You cannot change your own role." };
      }
      if (msg.includes("LAST_ADMIN")) {
        return { ok: false as const, error: "This is the last admin account and cannot be changed." };
      }
      if (msg.includes("NOT_FOUND")) {
        return { ok: false as const, error: "That account no longer exists." };
      }
      return { ok: false as const, error: "Could not update that account's role." };
    }
    return { ok: true as const };
  });

export type DeletionLogRow = {
  id: string;
  actor_email: string | null;
  target_type: string;
  target_label: string | null;
  action: string;
  created_at: string;
};

export const listDeletionHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as Ctx);
    const { data } = await context.supabase.rpc("admin_deletion_history");
    return { entries: (data ?? []) as unknown as DeletionLogRow[] };
  });

/** Admin-only: removes a SAKADA store/application, keeping past orders intact. */
export const deleteStore = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { id: string }) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { error } = await context.supabase.rpc("admin_delete_store", { p_store_id: data.id });
    if (error) {
      const msg = error.message ?? "";
      if (msg.includes("NOT_FOUND")) return { ok: false as const, error: "That store was already removed." };
      if (msg.includes("FORBIDDEN")) return { ok: false as const, error: "Only admins can delete a store." };
      console.error("delete store failed", error);
      return { ok: false as const, error: "Could not delete that store." };
    }
    return { ok: true as const };
  });

/**
 * Admin-only: removes a customer's account so the same email/mobile can register
 * again. Orders are kept and detached (the name on the order stays).
 */
export const deleteCustomer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { userId: string }) => z.object({ userId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { error } = await context.supabase.rpc("admin_purge_customer_records", {
      p_user_id: data.userId,
    });
    if (error) {
      const msg = error.message ?? "";
      if (msg.includes("CANNOT_MODIFY_SELF")) {
        return { ok: false as const, error: "You cannot delete your own account." };
      }
      if (msg.includes("NOT_A_CUSTOMER")) {
        return { ok: false as const, error: "Admin and staff accounts cannot be deleted here. Set them to Customer first." };
      }
      if (msg.includes("NOT_FOUND")) {
        return { ok: false as const, error: "That account no longer exists." };
      }
      console.error("delete customer failed", error);
      return { ok: false as const, error: "Could not delete that customer." };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (authError && !/not found/i.test(authError.message ?? "")) {
      console.error("auth delete failed", authError);
      return {
        ok: false as const,
        error: "The customer's records were removed but their login could not be deleted. Please try again.",
      };
    }
    return { ok: true as const };
  });
