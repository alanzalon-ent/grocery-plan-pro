import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getSettings, saveSettings } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/_authenticated/admin/settings")({
  component: AdminSettings,
});

type Form = {
  store_name: string;
  logo_url: string;
  description: string;
  phone: string;
  email: string;
  pickup_instructions: string;
  currency: string;
  low_stock_threshold: string;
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
        low_stock_threshold: String(s.low_stock_threshold ?? 5),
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
          low_stock_threshold: Math.round(Number(input.low_stock_threshold) || 0),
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
    <div className="max-w-2xl">
      <h1 className="text-2xl font-700 text-primary">Store settings</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        The low-stock threshold is internal only and never shown to customers.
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
          <div>
            <Label htmlFor="s-threshold">Low stock threshold</Label>
            <Input id="s-threshold" type="number" min="0" required {...field("low_stock_threshold")} />
          </div>
        </div>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save settings"}
        </Button>
      </form>
    </div>
  );
}
