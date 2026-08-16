import * as React from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ClipboardList,
  Home,
  LogOut,
  Menu,
  Search,
  Shield,
  ShoppingBasket,
  Store,
  Tags,
  User,
  X,
} from "lucide-react";
import { LOGO_URL } from "@/lib/brand";
import { useCart } from "@/lib/cart";
import { useSession } from "@/lib/use-session";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getAdminSession } from "@/lib/admin.functions";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const SHOP_SEARCH = { q: "", category: "", sort: "name" } as const;

const NAV = [
  { to: "/", label: "Home", icon: Home },
  { to: "/shop", label: "Shop", icon: Tags },
  { to: "/orders", label: "Track Order", icon: ClipboardList },
  { to: "/about", label: "Visit Us", icon: Store },
] as const;

function useIsAdmin() {
  const { user, loading } = useSession();
  const { data } = useQuery({
    queryKey: ["admin-session", user?.id ?? "none"],
    queryFn: () => getAdminSession(),
    enabled: Boolean(user),
    retry: false,
  });
  return { user, loading, isAdmin: Boolean(user && data?.isAdmin) };
}

function AccountButton() {
  const { user, loading, isAdmin } = useIsAdmin();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  if (loading) return null;

  if (!user) {
    return (
      <Button asChild variant="outline" className="gap-2 rounded-full">
        <Link to="/account/auth" search={{ redirect: "", mode: "signin" }}>
          <User className="size-4" />
          <span className="hidden sm:inline">Sign in</span>
        </Link>
      </Button>
    );
  }

  const signOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/", replace: true });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="gap-2 rounded-full" title="My account">
          <User className="size-4" />
          <span className="hidden sm:inline">{isAdmin ? "Admin" : "Account"}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="truncate">{user.email}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/account/orders">
            <ClipboardList className="size-4" /> My orders
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/account/store">
            <Store className="size-4" /> My store / SAKADA
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/account">
            <User className="size-4" /> Profile
          </Link>
        </DropdownMenuItem>
        {isAdmin && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to="/admin">
                <Shield className="size-4" /> Store admin
              </Link>
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()}>
          <LogOut className="size-4" /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}


export function StoreLogo({ className = "h-11 w-11" }: { className?: string }) {
  return (
    <img
      src={LOGO_URL}
      alt="De Silva Mini Mart logo"
      className={`${className} rounded-full object-contain`}
      width={64}
      height={64}
    />
  );
}

export function StoreShell({
  children,
  storeName = "De Silva Mini Mart",
  phone,
  email,
  pickupInstructions,
}: {
  children: React.ReactNode;
  storeName?: string | undefined;
  phone?: string | null | undefined;
  email?: string | null | undefined;
  pickupInstructions?: string | null | undefined;
}) {
  const { count } = useCart();
  const { user, isAdmin } = useIsAdmin();
  const [open, setOpen] = React.useState(false);


  return (
    <div className="flex min-h-screen flex-col bg-background">
      <div className="bg-primary px-4 py-2 text-center text-xs font-medium text-primary-foreground">
        Your Daily Essentials, Always Here — order online, pick up in store.
      </div>

      <header className="sticky top-0 z-40 border-b border-border/70 bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-18 max-w-6xl items-center gap-3 px-4 py-3">
          <Link to="/" className="flex items-center gap-3">
            <StoreLogo />
            <span className="font-display text-lg leading-tight font-700 text-primary sm:text-xl">
              {storeName}
            </span>
          </Link>

          <nav className="ml-auto hidden items-center gap-1 md:flex">
            {NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="rounded-full px-4 py-2 text-sm font-medium text-foreground/80 transition-colors hover:bg-accent hover:text-accent-foreground"
                activeProps={{ className: "bg-accent text-accent-foreground" }}
                activeOptions={{ exact: item.to === "/" }}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2 md:ml-2">
            <Button asChild variant="outline" size="icon" className="md:hidden" aria-label="Search products">
              <Link to="/shop" search={{ q: "", category: "", sort: "name" }}>
                <Search className="size-4" />
              </Link>
            </Button>
            <AccountButton />
            <Button asChild className="relative gap-2 rounded-full">
              <Link to="/cart">
                <ShoppingBasket className="size-4" />
                <span className="hidden sm:inline">Basket</span>
                {count > 0 && (
                  <Badge className="absolute -top-2 -right-2 h-5 min-w-5 justify-center rounded-full bg-highlight px-1.5 text-highlight-foreground">
                    {count}
                  </Badge>
                )}
              </Link>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              aria-label="Toggle menu"
              onClick={() => setOpen((v) => !v)}
            >
              {open ? <X className="size-5" /> : <Menu className="size-5" />}
            </Button>
          </div>
        </div>

        {open && (
          <nav className="border-t border-border bg-card px-4 py-3 md:hidden">
            <p className="px-3 pt-1 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Store
            </p>
            {NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setOpen(false)}
                activeOptions={{ exact: item.to === "/" }}
                activeProps={{ className: "bg-accent text-accent-foreground" }}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/80 hover:bg-accent"
              >
                <item.icon className="size-4" />
                {item.label}
              </Link>
            ))}
            <Link
              to="/cart"
              onClick={() => setOpen(false)}
              activeProps={{ className: "bg-accent text-accent-foreground" }}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/80 hover:bg-accent"
            >
              <ShoppingBasket className="size-4" />
              Cart{count > 0 ? ` (${count})` : ""}
            </Link>

            <p className="px-3 pt-3 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              My account
            </p>
            {user ? (
              <>
                <Link
                  to="/account/orders"
                  onClick={() => setOpen(false)}
                  activeProps={{ className: "bg-accent text-accent-foreground" }}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/80 hover:bg-accent"
                >
                  <ClipboardList className="size-4" /> My orders
                </Link>
                <Link
                  to="/account/store"
                  onClick={() => setOpen(false)}
                  activeProps={{ className: "bg-accent text-accent-foreground" }}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/80 hover:bg-accent"
                >
                  <Store className="size-4" /> My store / SAKADA
                </Link>
                <Link
                  to="/account"
                  onClick={() => setOpen(false)}
                  activeOptions={{ exact: true }}
                  activeProps={{ className: "bg-accent text-accent-foreground" }}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/80 hover:bg-accent"
                >
                  <User className="size-4" /> Profile
                </Link>
                {isAdmin && (
                  <>
                    <p className="px-3 pt-3 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      Admin
                    </p>
                    <Link
                      to="/admin"
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/80 hover:bg-accent"
                    >
                      <Shield className="size-4" /> Store admin
                    </Link>
                  </>
                )}
              </>
            ) : (
              <Link
                to="/account/auth"
                search={{ redirect: "", mode: "signin" }}
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/80 hover:bg-accent"
              >
                <User className="size-4" /> Sign in / Sign up
              </Link>
            )}
          </nav>
        )}

      </header>

      <main className="flex-1">{children}</main>

      <footer className="mt-16 border-t border-border bg-primary text-primary-foreground">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <div className="flex items-center gap-3">
              <StoreLogo className="h-12 w-12 bg-primary-foreground/10" />
              <span className="font-display text-lg font-700">{storeName}</span>
            </div>
            <p className="mt-3 text-sm text-primary-foreground/80">
              Your neighbourhood mini mart for daily essentials. Reserve your basket online and collect
              it at the counter.
            </p>
          </div>
          <div>
            <h2 className="font-display text-base">Store pickup</h2>
            <p className="mt-3 text-sm whitespace-pre-line text-primary-foreground/80">
              {pickupInstructions ?? "Bring your order number to the counter to collect and pay."}
            </p>
          </div>
          <div>
            <h2 className="font-display text-base">Get in touch</h2>
            <ul className="mt-3 space-y-1.5 text-sm text-primary-foreground/80">
              {phone && <li>Phone: {phone}</li>}
              {email && <li>Email: {email}</li>}
              <li>
                <Link to="/orders" className="underline underline-offset-4">
                  Track an existing order
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-primary-foreground/15 px-4 py-4 text-center text-xs text-primary-foreground/70">
          © {new Date().getFullYear()} {storeName}. All rights reserved.
        </div>
      </footer>
    </div>
  );
}
