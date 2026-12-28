import * as React from "react";
import { Link } from "@tanstack/react-router";
import { ClipboardList, LayoutGrid, ShoppingBasket, Store, User } from "lucide-react";
import { LOGO_URL } from "@/lib/brand";
import { useCart } from "@/lib/cart";
import { useSession } from "@/lib/use-session";
import { useQuery } from "@tanstack/react-query";
import { adminSessionQuery } from "@/lib/admin-session-query";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NotificationBell } from "@/components/store/NotificationBell";
import { OfflineBanner } from "@/components/store/OfflineBanner";
import { BrandSplash } from "@/components/store/BrandSplash";
import { useStaffStorefrontGuard } from "@/lib/use-operations-guard";


export function StoreLogo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <img
      src={LOGO_URL}
      alt="De Silva Mini Mart logo"
      className={`${className} rounded-xl object-contain`}
      width={64}
      height={64}
    />
  );
}

function AdminShortcut() {
  const { user } = useSession();
  const { data } = useQuery({ ...adminSessionQuery, enabled: Boolean(user) });
  // Only admins may switch between shopping and operations; staff are operations-only.
  if (!user || !data?.isAdmin) return null;

  return (
    <Button asChild variant="outline" size="sm" className="rounded-full">
      <Link to="/admin">Admin</Link>
    </Button>
  );
}

function TabItem({
  to,
  label,
  icon: Icon,
  exact,
  badge,
}: {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  exact?: boolean;
  badge?: number;
}) {
  return (
    <Link
      to={to}
      activeOptions={{ exact: Boolean(exact) }}
      activeProps={{ className: "text-primary" }}
      inactiveProps={{ className: "text-muted-foreground" }}
      className="relative flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition-colors"
    >
      <span className="relative">
        <Icon className="size-5" />
        {badge && badge > 0 ? (
          <Badge
            key={badge}
            className="pos-cart-pop absolute -top-2 -right-3 h-4 min-w-4 justify-center rounded-full bg-highlight px-1 text-[10px] leading-none text-highlight-foreground"
          >
            {badge}
          </Badge>
        ) : null}
      </span>
      {label}
    </Link>
  );
}

/**
 * App-style shell: compact top bar + fixed bottom tab bar.
 * Mobile/tablet first — ordering is the priority, no marketing chrome.
 */
export function StoreShell({
  children,
  storeName = "De Silva Mini Mart",
  allowStaff = false,
}: {
  children: React.ReactNode;
  storeName?: string | undefined;
  allowStaff?: boolean;
  phone?: string | null | undefined;
  email?: string | null | undefined;
  pickupInstructions?: string | null | undefined;
}) {
  const { count } = useCart();
  // Staff accounts are operations-only: any customer screen sends them to Orders.
  const { blocked } = useStaffStorefrontGuard(!allowStaff);

  if (blocked) return <BrandSplash message="Opening your orders board…" />;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <OfflineBanner />
      <header className="sticky top-0 z-40 border-b border-border/70 bg-card/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto grid h-14 max-w-4xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4">
          <Link to="/" className="flex min-w-0 items-center gap-2">
            <StoreLogo />
            <span className="truncate font-display text-base leading-tight font-700 text-primary">
              {storeName}
            </span>
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            <Button asChild variant="ghost" size="sm" className="rounded-full">
              <Link to="/about" aria-label="Store Profile — paano umorder">
                <Store className="size-5" />
                <span className="hidden sm:inline">Store Profile</span>
              </Link>
            </Button>
            <NotificationBell audience="customer" />
            <AdminShortcut />
          </div>

        </div>
      </header>

      <main className="flex-1 pb-[calc(6rem+env(safe-area-inset-bottom))]">{children}</main>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-card/98 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <div className="mx-auto flex max-w-4xl items-stretch">
          <TabItem to="/" label="Shop" icon={LayoutGrid} exact />
          <TabItem to="/orders" label="Orders" icon={ClipboardList} />
          <TabItem to="/cart" label="Cart" icon={ShoppingBasket} badge={count} />
          <TabItem to="/account" label="Account" icon={User} />
        </div>
      </nav>
    </div>
  );
}
