import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      throw redirect({ to: "/login", search: { redirect: location.pathname, mode: "signin" } });
    }

    // Full password login is required again every two months.
    const { data: status } = await supabase.rpc("my_auth_status");
    const valid = (status as { valid?: boolean } | null)?.valid;
    if (valid === false) {
      await supabase.auth.signOut();
      throw redirect({ to: "/login", search: { redirect: location.pathname, mode: "signin" } });
    }

    return { user: data.user };
  },
  component: () => <Outlet />,
});
