import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type MyStore = {
  id: string;
  store_name: string;
  store_address: string | null;
  contact_number: string | null;
  business_type: string | null;
  notes: string | null;
  sakada_status: "pending" | "approved" | "rejected" | "suspended";
  applied_at: string;
  reviewed_at: string | null;
  review_note: string | null;
};

export const getMyStore = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase.rpc("my_store");
    return { store: (data ?? null) as MyStore | null };
  });

const applySchema = z.object({
  store_name: z.string().trim().min(2).max(80),
  store_address: z.string().trim().max(200).optional().or(z.literal("")),
  contact_number: z.string().trim().max(20).optional().or(z.literal("")),
  business_type: z.string().trim().max(60).optional().or(z.literal("")),
  notes: z.string().trim().max(400).optional().or(z.literal("")),
});

export type ApplyForStoreInput = z.infer<typeof applySchema>;

export const applyForStore = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: ApplyForStoreInput) => applySchema.parse(data))
  .handler(async ({ data, context }) => {
    const { data: store, error } = await context.supabase.rpc("apply_for_store", {
      p_store_name: data.store_name,
      p_store_address: data.store_address ?? "",
      p_contact_number: data.contact_number ?? "",
      p_business_type: data.business_type ?? "",
      p_notes: data.notes ?? "",
    });

    if (error) {
      const message = error.message ?? "";
      if (message.includes("STORE_SUSPENDED")) {
        return {
          ok: false as const,
          error: "This store account is suspended. Please contact the mini mart.",
        };
      }
      if (message.includes("INVALID_STORE_NAME")) {
        return { ok: false as const, error: "Please enter a valid store name." };
      }
      return { ok: false as const, error: "Could not submit your store application." };
    }

    return { ok: true as const, store: (store ?? null) as MyStore | null };
  });
