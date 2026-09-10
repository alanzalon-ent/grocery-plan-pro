/*
 * De Silva Mini Mart — push messaging service worker.
 *
 * This worker exists ONLY to receive Web Push messages and route notification
 * clicks. It deliberately registers no `fetch` handler, caches nothing and is
 * not an app-shell/offline worker, so it can never serve a stale bundle.
 */

const APP_NAME = "De Silva Mini Mart - Online Ordering";
const ICON_VERSION = "5";
const FALLBACK_ICON = `/app-icon-192.png?v=${ICON_VERSION}`;
const BADGE_ICON = `/app-icon-64.png?v=${ICON_VERSION}`;


self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // No app-shell cache is used, but evict anything a previous worker left
      // behind so old branding can never be served from cache storage.
      try {
        const names = await caches.keys();
        await Promise.allSettled(
          names.filter((n) => n.startsWith("dsm-")).map((n) => caches.delete(n)),
        );
      } catch {
        /* cache storage unavailable — push still works */
      }
      await self.clients.claim();
    })(),
  );
});


self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: APP_NAME, body: event.data ? event.data.text() : "" };
  }

  const title = payload.title || APP_NAME;
  const route = payload.route || "/";
  const options = {
    body: payload.body || "",
    icon: payload.icon || FALLBACK_ICON,
    badge: payload.badge || BADGE_ICON,
    // Stable tag => the OS replaces an older alert for the same event.
    tag: payload.event_key || payload.notification_id || title,
    renotify: true,
    vibrate: [120, 60, 120],
    timestamp: Date.now(),
    data: {
      route,
      event_key: payload.event_key || null,
      kind: payload.kind || null,
      notification_id: payload.notification_id || null,
      order_id: payload.order_id || null,
      order_number: payload.order_number || null,
      display_no: payload.display_no ?? null,
    },
    actions: [{ action: "open", title: payload.action_label || "Open" }],
  };

  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, options);
      // Let any foreground tab refresh its inbox without playing a second sound.
      const clientList = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of clientList) {
        client.postMessage({ type: "dsm:push", payload });
      }
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const route = (event.notification.data && event.notification.data.route) || "/";
  const target = new URL(route, self.location.origin);

  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of clientList) {
        if (new URL(client.url).origin !== target.origin) continue;
        if ("focus" in client) {
          await client.focus();
          if ("navigate" in client) {
            try {
              await client.navigate(target.href);
            } catch {
              client.postMessage({ type: "dsm:navigate", route: target.pathname + target.search });
            }
          } else {
            client.postMessage({ type: "dsm:navigate", route: target.pathname + target.search });
          }
          return;
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow(target.href);
    })(),
  );
});
