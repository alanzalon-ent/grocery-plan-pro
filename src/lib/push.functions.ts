import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Public VAPID key — safe to expose; it is the client half of the push identity. */
export const getPushPublicKey = createServerFn({ method: "GET" }).handler(async () => {
  return { publicKey: process.env["VAPID_PUBLIC_KEY"] ?? "" };
});

export type PushDevice = {
  id: string;
  endpoint: string;
  user_agent: string | null;
  created_at: string;
  last_success_at: string | null;
};

export const listMyPushDevices = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("push_subscriptions")
      .select("id, endpoint, user_agent, created_at, last_success_at")
      .order("created_at", { ascending: false });
    if (error) return { devices: [] as PushDevice[], error: error.message };
    return { devices: (data ?? []) as PushDevice[] };
  });

export const savePushSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { endpoint: string; p256dh: string; auth: string; userAgent?: string }) => {
    if (!input?.endpoint?.startsWith("https://")) throw new Error("Invalid push endpoint");
    if (!input.p256dh || !input.auth) throw new Error("Missing push keys");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("push_subscriptions").upsert(
      {
        user_id: context.userId,
        endpoint: data.endpoint,
        p256dh: data.p256dh,
        auth: data.auth,
        user_agent: data.userAgent ?? null,
        failure_count: 0,
      },
      { onConflict: "endpoint" },
    );
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });

export const removePushSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { endpoint: string }) => input)
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("push_subscriptions")
      .delete()
      .eq("endpoint", data.endpoint);
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });

/** Native Android (Capacitor/FCM) device token for the signed-in user. */
export const saveNativePushToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { token: string; platform?: string; deviceLabel?: string }) => {
    if (!input?.token || input.token.length < 20) throw new Error("Invalid device token");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("native_push_tokens").upsert(
      {
        user_id: context.userId,
        token: data.token,
        platform: data.platform ?? "android",
        device_label: data.deviceLabel ?? null,
        is_active: true,
        failure_count: 0,
      },
      { onConflict: "token" },
    );
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });

export const removeNativePushToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { token: string }) => input)
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("native_push_tokens")
      .delete()
      .eq("token", data.token);
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });
