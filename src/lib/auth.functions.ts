import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type AuthStatus = {
  mobile: string | null;
  last_full_auth_at: string | null;
  expires_at: string | null;
  valid: boolean;
};

/** Called right after a successful mobile OTP verification. */
export const recordFullVerification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { full_name?: string; mobile?: string; email?: string }) =>
    z
      .object({
        full_name: z.string().trim().max(80).optional(),
        mobile: z.string().trim().max(20).optional(),
        email: z.string().trim().max(120).optional(),
      })
      .parse(data ?? {}),
  )
  .handler(async ({ data, context }) => {
    const args: { p_full_name?: string; p_mobile?: string; p_email?: string } = {};
    if (data.full_name) args.p_full_name = data.full_name;
    if (data.mobile) args.p_mobile = data.mobile;
    if (data.email) args.p_email = data.email;
    const { error } = await context.supabase.rpc("record_full_verification", args);
    if (error) {
      console.error("record_full_verification failed", error);
      return { ok: false as const };
    }
    return { ok: true as const };
  });

export const getAuthStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("my_auth_status");
    if (error || !data) {
      return {
        status: { mobile: null, last_full_auth_at: null, expires_at: null, valid: false } as AuthStatus,
      };
    }
    return { status: data as unknown as AuthStatus };
  });
