import * as React from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getMyProfile, updateMyProfile } from "@/lib/account.functions";
import { supabase } from "@/integrations/supabase/client";
import { StoreShell } from "@/components/store/StoreShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateTime } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/account/")({
  head: () => ({
    meta: [
      { title: "My Account | De Silva Mini Mart" },
      { name: "description", content: "Manage your De Silva Mini Mart profile details and contact number." },
      { property: "og:title", content: "My Account | De Silva Mini Mart" },
      { property: "og:description", content: "Customer profile for pickup orders." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AccountPage,
});

function AccountPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data, isLoading } = useQuery({ queryKey: ["my-profile"], queryFn: () => getMyProfile() });
  const [form, setForm] = React.useState<{ full_name: string; mobile: string } | null>(null);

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
      <div className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="font-display text-3xl font-700 text-primary">My account</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Your details prefill the pickup checkout form.
        </p>

        <div className="mt-6 flex gap-2">
          <Button asChild variant="outline" className="rounded-full">
            <Link to="/account/orders">My orders</Link>
          </Button>
          <Button asChild variant="outline" className="rounded-full">
            <Link to="/account/store">SAKADA store</Link>
          </Button>
          <Button variant="ghost" className="rounded-full" onClick={signOut}>
            Sign out
          </Button>
        </div>

        {isLoading || !form ? (
          <p className="mt-8 text-sm text-muted-foreground">Loading your profile…</p>
        ) : (
          <form
            className="mt-6 space-y-5 rounded-2xl border border-border bg-card p-6"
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
            <p className="text-xs text-muted-foreground">
              Member since {data?.profile ? formatDateTime(data.profile.created_at) : "—"}
            </p>
            <Button type="submit" className="rounded-full" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save profile"}
            </Button>
          </form>
        )}
      </div>
    </StoreShell>
  );
}
