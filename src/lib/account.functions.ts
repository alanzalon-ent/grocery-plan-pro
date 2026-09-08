import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type CustomerProfile = {
  id: string;
  full_name: string | null;
  email: string | null;
  mobile: string | null;
  created_at: string;
};

export const getMyProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("profiles")
      .select("id, full_name, email, mobile, created_at")
      .eq("id", context.userId)
      .maybeSingle();

    if (data) return { profile: data as CustomerProfile };

    const claims = context.claims as { email?: string; user_metadata?: Record<string, unknown> };
    const meta = (claims.user_metadata ?? {}) as { full_name?: string; mobile?: string };
    const { data: created } = await context.supabase
      .from("profiles")
      .insert({
        id: context.userId,
        email: claims.email ?? null,
        full_name: meta.full_name ?? null,
        mobile: meta.mobile ?? null,
      })
      .select("id, full_name, email, mobile, created_at")
      .maybeSingle();

    return { profile: (created ?? null) as CustomerProfile | null };
  });

export const updateMyProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { full_name: string; mobile: string }) =>
    z
      .object({
        full_name: z.string().trim().min(2).max(80),
        mobile: z
          .string()
          .trim()
          .regex(/^(\+?63|0)?9\d{9}$/, "Enter a valid PH mobile number"),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const claims = context.claims as { email?: string };
    const { error } = await context.supabase.from("profiles").upsert({
      id: context.userId,
      email: claims.email ?? null,
      full_name: data.full_name,
      mobile: data.mobile,
    });
    if (error) return { ok: false as const, error: "Could not save your profile." };
    return { ok: true as const };
  });

export type MyOrder = {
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

export const getMyOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("my_orders");
    const orders: MyOrder[] = error ? [] : ((data ?? []) as unknown as MyOrder[]);
    return { orders };
  });
