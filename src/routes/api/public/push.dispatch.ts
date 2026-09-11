import { createFileRoute } from "@tanstack/react-router";
import { buildPushPayload, type PushSubscription } from "@block65/webcrypto-web-push";

type NotificationRow = {
  id: string;
  recipient_id: string;
  audience: "customer" | "admin";
  kind: string;
  event_key: string;
  title: string;
  body: string;
  order_id: string | null;
  order_number: string | null;
  store_id: string | null;
  data: Record<string, unknown> | null;
};

function shortNo(value: unknown) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? `#${String(n).padStart(4, "0")}` : null;
}

/** Route for a device notification — always by stable internal id. */
function routeFor(n: NotificationRow) {
  if (n.kind === "sakada_application") {
    return n.audience === "admin" ? "/admin/stores" : "/account/store";
  }
  if (n.audience === "admin") return n.order_id ? `/admin/order/${n.order_id}` : "/admin";
  return n.order_number ? `/orders?order=${encodeURIComponent(n.order_number)}` : "/orders?order=";
}

/** Lock-screen safe body: no customer names, totals or contact details. */
function bodyFor(n: NotificationRow) {
  const short = shortNo(n.data?.["display_no"]);
  if (n.kind === "new_order") {
    const items = Number(n.data?.["item_count"] ?? 0);
    return `${short ?? "New order"} · ${items} item${items === 1 ? "" : "s"} waiting to be accepted.`;
  }
  if (n.kind === "sakada_application") {
    return n.audience === "admin"
      ? "A store has applied for SAKADA wholesale pricing."
      : n.body;
  }
  return short ? `${short} · ${n.body}` : n.body;
}

export const Route = createFileRoute("/api/public/push/dispatch")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const { data: config } = await supabaseAdmin
          .from("app_config")
          .select("key, value")
          .in("key", ["push_dispatch_secret"]);
        const secret = config?.find((row) => row.key === "push_dispatch_secret")?.value;
        if (!secret || request.headers.get("x-push-secret") !== secret) {
          return new Response("Unauthorized", { status: 401 });
        }

        let notificationId: string | null = null;
        try {
          const payload = (await request.json()) as { notification_id?: string };
          notificationId = payload.notification_id ?? null;
        } catch {
          return new Response("Bad request", { status: 400 });
        }
        if (!notificationId) return new Response("Bad request", { status: 400 });

        const { data: notification } = await supabaseAdmin
          .from("notifications")
          .select("*")
          .eq("id", notificationId)
          .maybeSingle();
        if (!notification) {
          console.error("[push] notification not found", notificationId);
          return new Response("ok");
        }
        const n = notification as unknown as NotificationRow;

        const { data: subs } = await supabaseAdmin
          .from("push_subscriptions")
          .select("id, endpoint, p256dh, auth")
          .eq("user_id", n.recipient_id);
        // Native Android (Capacitor/FCM) devices for the same recipient.
        const { data: nativeTokens } = await supabaseAdmin
          .from("native_push_tokens")
          .select("id, token")
          .eq("user_id", n.recipient_id)
          .eq("is_active", true);

        const webSubs = subs ?? [];
        const natives = nativeTokens ?? [];
        if (webSubs.length === 0 && natives.length === 0) {
          console.warn("[push] no devices subscribed for recipient", n.recipient_id, n.kind);
          return new Response("ok");
        }

        const vapid = {
          subject: process.env["VAPID_SUBJECT"] ?? "mailto:notifications@desilvaminimart.app",
          publicKey: process.env["VAPID_PUBLIC_KEY"] ?? "",
          privateKey: process.env["VAPID_PRIVATE_KEY"] ?? "",
        };
        if (webSubs.length > 0 && (!vapid.publicKey || !vapid.privateKey)) {
          return new Response("Push not configured", { status: 503 });
        }

        const message = JSON.stringify({
          title: n.title,
          body: bodyFor(n),
          route: routeFor(n),
          icon: "/app-icon-192.png?v=5",
          badge: "/app-icon-64.png?v=5",
          event_key: n.event_key,
          kind: n.kind,
          notification_id: n.id,
          order_id: n.order_id,
          order_number: n.order_number,
          display_no: n.data?.["display_no"] ?? null,
          action_label: n.kind === "sakada_application" ? "Open" : "View order",
        });

        let sent = 0;
        for (const sub of subs) {
          // Unique (notification_id, subscription_id) makes a duplicate push impossible.
          const { error: claimError } = await supabaseAdmin.from("push_deliveries").insert({
            notification_id: n.id,
            subscription_id: sub.id,
            event_key: n.event_key,
            status: "sending",
          });
          if (claimError) continue; // already dispatched for this device

          const subscription: PushSubscription = {
            endpoint: sub.endpoint,
            expirationTime: null,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          };

          try {
            const init = await buildPushPayload(
              { data: message, options: { ttl: 60 * 60 * 12, urgency: "high" } },
              subscription,
              vapid,
            );
            const response = await fetch(sub.endpoint, init);

            if (response.status === 404 || response.status === 410) {
              await supabaseAdmin.from("push_subscriptions").delete().eq("id", sub.id);
              continue;
            }
            if (!response.ok) {
              console.error("[push] endpoint rejected", response.status, await response.text());
              await supabaseAdmin

                .from("push_deliveries")
                .update({ status: "failed", detail: `HTTP ${response.status}` })
                .eq("notification_id", n.id)
                .eq("subscription_id", sub.id);
              continue;
            }

            sent += 1;
            await supabaseAdmin
              .from("push_deliveries")
              .update({ status: "sent" })
              .eq("notification_id", n.id)
              .eq("subscription_id", sub.id);
            await supabaseAdmin
              .from("push_subscriptions")
              .update({ last_success_at: new Date().toISOString(), failure_count: 0 })
              .eq("id", sub.id);
          } catch (error) {
            console.error("[push] send failed", error);
            await supabaseAdmin

              .from("push_deliveries")
              .update({
                status: "failed",
                detail: error instanceof Error ? error.message.slice(0, 200) : "send failed",
              })
              .eq("notification_id", n.id)
              .eq("subscription_id", sub.id);
          }
        }

        return Response.json({ ok: true, sent, devices: subs.length });
      },
    },
  },
});
