import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  addAdminAccess,
  getSettings,
  listAdminAccess,
  removeAdminAccess,
  saveSettings,
  setAdminAccessActive,
} from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useStaffRole } from "./admin";
import { PersonalSettings } from "@/components/store/PersonalSettings";
import { BrandSplash } from "@/components/store/BrandSplash";

export const Route = createFileRoute("/_authenticated/admin/settings")({
  component: SettingsScreen,
});

/**
 * Staff see device + personal settings only. Admins additionally get the
 * store-wide configuration below; every mutation stays admin-guarded server-side.
 */
function SettingsScreen() {
  const { isAdmin, isLoading } = useStaffRole();
  if (isLoading) return <BrandSplash message="Checking your access…" fullScreen={false} />;
  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div>
        <h1 className="font-display text-xl font-700 text-primary">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Notifications, sound and security for this device.
        </p>
      </div>
      <PersonalSettings />
      {isAdmin && <AdminSettings />}
    </div>
  );
}


type Form = {
  store_name: string;
  logo_url: string;
  description: string;
  phone: string;
  email: string;
  pickup_instructions: string;
  currency: string;

};

function AdminSettings() {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ["admin-settings"], queryFn: () => getSettings() });
  const [form, setForm] = React.useState<Form | null>(null);

  React.useEffect(() => {
    const s = data?.settings as any;
    if (s && !form) {
      setForm({
        store_name: s.store_name ?? "",
        logo_url: s.logo_url ?? "",
        description: s.description ?? "",
        phone: s.phone ?? "",
        email: s.email ?? "",
        pickup_instructions: s.pickup_instructions ?? "",
        currency: s.currency ?? "PHP",

      });
    }
  }, [data, form]);

  const save = useMutation({
    mutationFn: (input: Form) =>
      saveSettings({
        data: {
          store_name: input.store_name,
          logo_url: input.logo_url,
          description: input.description,
          phone: input.phone,
          email: input.email,
          pickup_instructions: input.pickup_instructions,
          currency: input.currency,

        },
      }),
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Settings saved");
      void queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
      void queryClient.invalidateQueries({ queryKey: ["storefront"] });
    },
    onError: () => toast.error("Could not save settings."),
  });

  if (!form) return <p className="text-sm text-muted-foreground">Loading settings…</p>;

  const field = (key: keyof Form) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm({ ...form, [key]: e.target.value }),
  });

  return (
    <div className="max-w-2xl border-t border-border pt-8">
      <h2 className="font-display text-xl font-700 text-primary">Store & system settings</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Admin only. Only the details below are shown to customers on the storefront.
      </p>



      <form
        className="mt-6 space-y-5 rounded-2xl border border-border bg-card p-5"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(form);
        }}
      >
        <div>
          <Label htmlFor="s-name">Store name</Label>
          <Input id="s-name" required {...field("store_name")} />
        </div>
        <div>
          <Label htmlFor="s-desc">Short description</Label>
          <Textarea id="s-desc" rows={2} {...field("description")} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="s-phone">Contact number</Label>
            <Input id="s-phone" {...field("phone")} />
          </div>
          <div>
            <Label htmlFor="s-email">Contact email</Label>
            <Input id="s-email" type="email" {...field("email")} />
          </div>
        </div>
        <div>
          <Label htmlFor="s-pickup">Pickup instructions</Label>
          <Textarea id="s-pickup" rows={3} {...field("pickup_instructions")} />
        </div>
        <div>
          <Label htmlFor="s-logo">Logo URL</Label>
          <Input id="s-logo" {...field("logo_url")} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="s-currency">Currency code</Label>
            <Input id="s-currency" required {...field("currency")} />
          </div>
        </div>
        <div className="pt-2">
          <Button type="submit" disabled={save.isPending} className="w-full sm:w-auto">
            {save.isPending ? "Saving…" : "Save settings"}
          </Button>
        </div>
      </form>

      <AdminAccessSection />
    </div>
  );
}

function AdminAccessSection() {
  const queryClient = useQueryClient();
  const [email, setEmail] = React.useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["admin-access"],
    queryFn: () => listAdminAccess(),
  });

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["admin-access"] });
  const handle = (result: { ok: boolean; error?: string }, message: string) => {
    if (!result.ok) {
      toast.error(result.error ?? "Action failed.");
      return;
    }
    toast.success(message);
    refresh();
  };

  const add = useMutation({
    mutationFn: (value: string) => addAdminAccess({ data: { email: value } }),
    onSuccess: (result) => {
      handle(result, "Admin email added");
      if (result.ok) setEmail("");
    },
    onError: () => toast.error("Could not add that email."),
  });

  const setActive = useMutation({
    mutationFn: (input: { id: string; active: boolean }) => setAdminAccessActive({ data: input }),
    onSuccess: (result) => handle(result, "Admin access updated"),
    onError: () => toast.error("Could not update admin access."),
  });

  const remove = useMutation({
    mutationFn: (id: string) => removeAdminAccess({ data: { id } }),
    onSuccess: (result) => handle(result, "Admin email removed"),
    onError: () => toast.error("Could not remove that email."),
  });

  const entries = data?.entries ?? [];

  return (
    <section className="mt-10 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-xl font-700 text-primary">Admin Access</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Only listed emails can manage the store. Access is granted once the person signs up and confirms
        their email address. There is no public admin registration.
      </p>

      <form
        className="mt-5 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate(email.trim());
        }}
      >
        <Input
          type="email"
          required
          placeholder="new.admin@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-label="Admin email"
        />
        <Button type="submit" disabled={add.isPending}>
          {add.isPending ? "Adding…" : "Add admin email"}
        </Button>
      </form>

      {isLoading ? (
        <p className="mt-5 text-sm text-muted-foreground">Loading admin access…</p>
      ) : (
        <ul className="mt-5 divide-y divide-border">
          {entries.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center gap-2 py-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{entry.email}</p>
                <p className="text-xs text-muted-foreground">
                  {entry.is_active ? "Active" : "Deactivated"} ·{" "}
                  {!entry.has_account
                    ? "No account yet"
                    : entry.email_confirmed
                      ? entry.is_admin
                        ? "Admin access granted"
                        : "Email confirmed"
                      : "Email not confirmed"}
                  {entry.is_self ? " · you" : ""}
                </p>
              </div>
              <div className="ml-auto flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={entry.is_self || setActive.isPending}
                  onClick={() => setActive.mutate({ id: entry.id, active: !entry.is_active })}
                >
                  {entry.is_active ? "Deactivate" : "Activate"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  disabled={entry.is_self || remove.isPending}
                  onClick={() => remove.mutate(entry.id)}
                >
                  Remove
                </Button>
              </div>
            </li>
          ))}
          {entries.length === 0 && (
            <li className="py-3 text-sm text-muted-foreground">No admin emails listed yet.</li>
          )}
        </ul>
      )}
    </section>
  );
}
