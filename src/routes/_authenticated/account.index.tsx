import * as React from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronRight, LogOut, ShieldCheck, Store, Tag, User } from "lucide-react";
import { getMyProfile, updateMyProfile } from "@/lib/account.functions";
import { getMyStore } from "@/lib/store-account.functions";
import { supabase } from "@/integrations/supabase/client";
import { StoreShell } from "@/components/store/StoreShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/account/")({
  head: () => ({
    meta: [
      { title: "My Account | De Silva Mini Mart" },
      { name: "description", content: "Manage your De Silva Mini Mart profile, store and SAKADA status." },
      { property: "og:title", content: "My Account | De Silva Mini Mart" },
      { property: "og:description", content: "Customer profile for pickup orders." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AccountPage,
});

function Row({
  to,
  icon: Icon,
  label,
  hint,
  right,
}: {
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  hint?: string;
  right?: React.ReactNode;
}) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-accent/50"
    >
      <Icon className="size-4 shrink-0 text-primary" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{label}</span>
        {hint && <span className="block truncate text-xs text-muted-foreground">{hint}</span>}
      </span>
      {right}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

function AccountPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data, isLoading } = useQuery({ queryKey: ["my-profile"], queryFn: () => getMyProfile() });
  const { data: storeData } = useQuery({ queryKey: ["my-store"], queryFn: () => getMyStore() });
  const [form, setForm] = React.useState<{ full_name: string; mobile: string } | null>(null);
  const store = storeData?.store ?? null;

  React.useEffect(() => {
    if (data?.profile && !form) {
      setForm({ full_name: data.profile.full_name ?? "", mobile: data.profile.mobile ?? "" });
    }
  }, [data, form]);

  const save = useMutation({
    mutationFn: (input: { full_name: string; mobile: string }) => updateMyProfile({ data: input }),
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Profile saved");
      void queryClient.invalidateQueries({ queryKey: ["my-profile"] });
    },
    onError: () => toast.error("Could not save your profile."),
  });

  const signOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/", replace: true });
  };

  return (
    <StoreShell>
      <div className="mx-auto max-w-2xl px-3 py-4">
        <h1 className="px-1 font-display text-xl font-700 text-primary">My account</h1>

        <div className="mt-3 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          <Row
            to="/account/orders"
            icon={User}
            label="My orders"
            hint={data?.profile?.email ?? "Your pickup order history"}
          />
          <Row
            to="/account/store"
            icon={Store}
            label="My store"
            hint={store?.store_name ?? "Add your store details"}
          />
          <Row
            to="/account/store"
            icon={Tag}
            label="SAKADA status"
            hint="Wholesale pricing for approved stores"
            right={
              <Badge
                className={
                  store?.sakada_status === "approved"
                    ? "bg-highlight text-highlight-foreground"
                    : "bg-secondary text-secondary-foreground"
                }
              >
                {store?.sakada_status ? store.sakada_status : "none"}
              </Badge>
            }
          />
        </div>

        <div className="mt-3 rounded-2xl border border-dashed border-border bg-card/60 p-4">
          <div className="flex items-center gap-2">
            <Tag className="size-4 text-highlight" />
            <p className="text-sm font-medium">How SAKADA prices appear</p>
            <Badge variant="outline" className="ml-auto text-[10px]">
              Example
            </Badge>
          </div>
          <p className="mt-2 flex items-center gap-2 text-sm">
            <span className="text-muted-foreground line-through">₱50.00</span>
            <span className="font-display font-700 text-primary">₱45.00</span>
            <Badge className="bg-highlight text-highlight-foreground">SAKADA</Badge>
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            Illustration only. Real wholesale prices are applied by the store once your account is
            approved.
          </p>
        </div>

        <div className="mt-3 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          <div className="flex items-center gap-3 px-4 py-3.5 opacity-70">
            <ShieldCheck className="size-4 shrink-0 text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">Security</span>
              <span className="block text-xs text-muted-foreground">
                Mobile OTP and PIN sign-in — coming soon
              </span>
            </span>
          </div>
          <div className="flex items-center gap-3 px-4 py-3.5 opacity-70">
            <User className="size-4 shrink-0 text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">Settings</span>
              <span className="block text-xs text-muted-foreground">
                Notifications and preferences — coming soon
              </span>
            </span>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-sm font-medium text-destructive hover:bg-accent/50"
          >
            <LogOut className="size-4" /> Sign out
          </button>
        </div>

        <h2 className="mt-6 px-1 text-sm font-700">Profile</h2>
        {isLoading || !form ? (
          <p className="mt-2 px-1 text-sm text-muted-foreground">Loading your profile…</p>
        ) : (
          <form
            className="mt-2 space-y-4 rounded-2xl border border-border bg-card p-4"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate(form);
            }}
          >
            <div>
              <Label htmlFor="p-name">Full name</Label>
              <Input
                id="p-name"
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="p-mobile">Mobile number</Label>
              <Input
                id="p-mobile"
                required
                inputMode="tel"
                placeholder="09171234567"
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="p-email">Email</Label>
              <Input id="p-email" value={data?.profile?.email ?? ""} readOnly disabled />
            </div>
            <Button type="submit" className="w-full rounded-full" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save profile"}
            </Button>
          </form>
        )}
      </div>
    </StoreShell>
  );
}
