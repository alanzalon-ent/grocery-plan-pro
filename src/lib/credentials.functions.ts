import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { identifierToEmail, mobileFromIdentityEmail } from "@/lib/identity";

const schema = z.object({
  current_password: z.string().min(1).max(200),
  new_identifier: z.string().trim().max(120).optional(),
  new_password: z.string().min(8).max(200).optional(),
});

/**
 * Change the sign-in identifier (mobile / email / account name) and/or password.
 * The current password is always re-verified first.
 */
export const changeCredentials = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => schema.parse(data))
  .handler(async ({ data, context }) => {
    const currentEmail = (context.claims as { email?: string }).email;
    if (!currentEmail) return { ok: false as const, error: "Account email unavailable." };

    if (!data.new_identifier && !data.new_password) {
      return { ok: false as const, error: "Nothing to change." };
    }

    let nextEmail: string | null = null;
    if (data.new_identifier) {
      nextEmail = identifierToEmail(data.new_identifier);
      if (!nextEmail) {
        return { ok: false as const, error: "Enter a valid mobile number, email or account name." };
      }
    }

    const { createClient } = await import("@supabase/supabase-js");
    const url = process.env["SUPABASE_URL"]!;
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
    const verifier = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
      global: {
        fetch: (input, init) => {
          const headers = new Headers(init?.headers);
          if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) {
            headers.delete("Authorization");
          }
          headers.set("apikey", key);
          return fetch(input, { ...init, headers });
        },
      },
    });

    const { error: verifyError } = await verifier.auth.signInWithPassword({
      email: currentEmail,
      password: data.current_password,
    });
    if (verifyError) return { ok: false as const, error: "Current password is incorrect." };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const update: { email?: string; password?: string; email_confirm?: boolean } = {};
    if (nextEmail && nextEmail !== currentEmail.toLowerCase()) {
      update.email = nextEmail;
      update.email_confirm = true;
    }
    if (data.new_password) update.password = data.new_password;

    if (Object.keys(update).length === 0) {
      return { ok: false as const, error: "Nothing to change." };
    }

    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(
      context.userId,
      update,
    );
    if (updateError) {
      const message = /already/i.test(updateError.message)
        ? "That sign-in name is already taken."
        : "Could not update your credentials.";
      return { ok: false as const, error: message };
    }

    if (update.email) {
      // Keep the admin allowlist pointing at the same person.
      const { data: allowRow } = await supabaseAdmin
        .from("admin_allowlist")
        .select("id")
        .eq("email", currentEmail.toLowerCase())
        .maybeSingle();
      if (allowRow) {
        await supabaseAdmin.from("admin_allowlist").update({ email: update.email }).eq("id", allowRow.id);
        await supabaseAdmin.rpc("sync_admin_roles");
      }

      const profileUpdate: { email: string; mobile?: string } = { email: update.email };
      const mobile = mobileFromIdentityEmail(update.email);
      if (mobile) profileUpdate.mobile = mobile;
      await supabaseAdmin.from("profiles").update(profileUpdate).eq("id", context.userId);
    }

    return { ok: true as const, email: update.email ?? currentEmail };
  });
