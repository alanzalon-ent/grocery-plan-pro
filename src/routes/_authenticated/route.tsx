import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

/**
 * The two-month full-login check used to run as a second network round trip
 * after the user lookup on EVERY navigation into an authenticated screen,
 * which is what made moving between pages feel slow. The two calls now run in
 * parallel and the status answer is reused for a short window per user. The
 * rule itself is unchanged: an expired session still signs the user out and
 * sends them to the login page, and the check re-runs at least every minute.
 */
const STATUS_TTL_MS = 60_000;
let statusCache: { userId: string; valid: boolean; at: number } | null = null;

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const cached = statusCache;
    const fresh = cached && Date.now() - cached.at < STATUS_TTL_MS ? cached : null;

    const [userResult, statusResult] = await Promise.all([
      supabase.auth.getUser(),
      fresh ? Promise.resolve(null) : supabase.rpc("my_auth_status"),
    ]);

    const { data, error } = userResult;
    if (error || !data.user) {
      statusCache = null;
      throw redirect({ to: "/login", search: { redirect: location.pathname, mode: "signin" } });
    }

    let valid: boolean | undefined;
    if (statusResult) {
      valid = (statusResult.data as { valid?: boolean } | null)?.valid;
      if (valid !== undefined) statusCache = { userId: data.user.id, valid, at: Date.now() };
    } else if (fresh && fresh.userId === data.user.id) {
      valid = fresh.valid;
    }

    if (valid === false) {
      statusCache = null;
      await supabase.auth.signOut();
      throw redirect({ to: "/login", search: { redirect: location.pathname, mode: "signin" } });
    }

    return { user: data.user };
  },
  component: () => <Outlet />,
});
