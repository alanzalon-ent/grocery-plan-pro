import * as React from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { getAdminSession } from "@/lib/admin.functions";
import { useSession } from "@/lib/use-session";

/**
 * Staff accounts are operations-only: they never enter the customer storefront.
 * Any customer screen calls this to bounce a staff member back to the Orders board.
 * Admins keep full access to both shells; customers and guests are untouched.
 */
export function useStaffStorefrontGuard(active = true) {
  const navigate = useNavigate();
  const { user, loading } = useSession();
  const { data } = useQuery({
    queryKey: ["admin-session", user?.id ?? "none"],
    queryFn: () => getAdminSession(),
    enabled: active && Boolean(user),
    retry: false,
    staleTime: 30_000,
  });

  const staffOnly = data?.role === "staff";

  React.useEffect(() => {
    if (!active || loading || !staffOnly) return;
    navigate({ to: "/admin", replace: true });
  }, [active, loading, staffOnly, navigate]);

  return { blocked: Boolean(active && staffOnly), role: data?.role ?? null };
}
