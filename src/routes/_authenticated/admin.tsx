import * as React from "react";
import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { listOrders } from "@/lib/admin.functions";
import { adminSessionQuery } from "@/lib/admin-session-query";

import { useAutoPrint } from "@/lib/use-printer";
import { FALLBACK_REFETCH_MS, useRealtimeOrders } from "@/lib/use-realtime-orders";
import { signOutEverything } from "@/lib/sign-out";
import { StoreLogo } from "@/components/store/StoreShell";
import { BrandSplash } from "@/components/store/BrandSplash";
import { NotificationBell } from "@/components/store/NotificationBell";
import { Button } from "@/components/ui/button";
import { useActiveScrollIntoView } from "@/hooks/use-scroll-into-view";

export type StaffRole = "admin" | "staff" | "customer";

const NAV = [
  { to: "/admin", label: "Orders", exact: true, adminOnly: false },
  { to: "/admin/products", label: "Products", exact: false, adminOnly: false },
  { to: "/admin/stores", label: "Stores / SAKADA", exact: false, adminOnly: false },
  { to: "/admin/settings", label: "Settings", exact: false, adminOnly: false },
  { to: "/admin/menu", label: "More", exact: false, adminOnly: true },

] as const;

function AdminNavItem({ item, active }: { item: (typeof NAV)[number]; active: boolean }) {
  const ref = useActiveScrollIntoView(active);
  return (
    <Link
      ref={ref as React.Ref<HTMLAnchorElement>}
      to={item.to}
      activeOptions={{ exact: item.exact }}
      activeProps={{ className: "bg-primary text-primary-foreground" }}
      className="shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap text-foreground/75 hover:bg-accent"
    >
      {item.label}
    </Link>
  );
}

/** Shared role for every screen inside the operations area. */
export function useStaffRole() {
  const { data, isLoading } = useQuery(adminSessionQuery);
  const role = (data?.role ?? "customer") as StaffRole;
  return { role, isAdmin: role === "admin", isStaff: role === "staff" || role === "admin", isLoading };
}


/** Wraps admin-only screens so staff cannot reach them by deep link. */
export function AdminOnly({ children }: { children: React.ReactNode }) {
  const { isAdmin, isLoading } = useStaffRole();
  if (isLoading) return <BrandSplash message="Checking your access…" fullScreen={false} />;
  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-border bg-card p-8 text-center">
        <h1 className="text-lg font-700">Admin only</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This section is available to store admins. Ask an admin if you need access.
        </p>
        <Button asChild variant="outline" className="mt-6 rounded-full">
          <Link to="/admin">Back to orders</Link>
        </Button>
      </div>
    );
  }
  return <>{children}</>;
}


export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Store Admin | De Silva Mini Mart" },
      { name: "description", content: "Manage orders, products, and inventory for De Silva Mini Mart." },
      { property: "og:title", content: "Store Admin | De Silva Mini Mart" },
      { property: "og:description", content: "Internal store management dashboard." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminLayout,
});

function AdminLayout() {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { role, isAdmin, isStaff, isLoading } = useStaffRole();

  // Auto print runs from the admin shell so it works on every admin screen.
  const { data: orderData } = useQuery({
    queryKey: ["admin-orders"],
    queryFn: () => listOrders(),
    enabled: isStaff,
    refetchInterval: FALLBACK_REFETCH_MS,
  });
  useRealtimeOrders(isStaff);
  useAutoPrint(orderData?.orders as Array<{ id: string; status: string }> | undefined);

  if (isLoading) {
    return <BrandSplash message="Checking your access…" />;
  }

  if (!isStaff) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="max-w-sm rounded-2xl border border-border bg-card p-8 text-center">
          <h1 className="text-xl font-700">Staff access required</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This account is not authorised to manage the store.
          </p>
          <Button
            className="mt-6 rounded-full"
            onClick={async () => {
              await signOutEverything();
              navigate({ to: "/login", search: { redirect: "", mode: "signin" }, replace: true });
            }}
          >
            Sign out
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen min-w-0 overflow-x-clip bg-accent/30">
      <header className="sticky top-0 z-40 border-b border-border bg-card pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-3">
          {/* Staff stay in operations; only admins can hop back to the storefront. */}
          <Link to={isAdmin ? "/" : "/admin"} className="flex min-w-0 items-center gap-2">
            <StoreLogo className="h-9 w-9" />
            <span className="truncate font-display font-700 text-primary">De Silva Mini Mart — {role === "admin" ? "Admin" : "Staff"}</span>
          </Link>
          <div className="ml-auto">
            <NotificationBell audience="admin" />
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 gap-2"
            onClick={async () => {
              await signOutEverything();
              navigate({ to: "/login", search: { redirect: "", mode: "signin" }, replace: true });
            }}
          >
            <LogOut className="size-4" /> <span className="hidden sm:inline">Sign out</span>
          </Button>
        </div>
        <nav className="scrollbar-hidden mx-auto flex max-w-7xl touch-pan-x gap-1 overflow-x-auto overscroll-x-contain px-4 pb-2">
          {NAV.filter((item) => isAdmin || !item.adminOnly).map((item) => (
            <AdminNavItem
              key={item.to}
              item={item}
              active={
                item.exact
                  ? pathname === item.to || pathname.startsWith("/admin/order/")
                  : pathname.startsWith(item.to)
              }
            />
          ))}
        </nav>
      </header>
      <main className="mx-auto min-w-0 max-w-7xl px-4 py-8 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <Outlet />
      </main>
    </div>
  );
}
