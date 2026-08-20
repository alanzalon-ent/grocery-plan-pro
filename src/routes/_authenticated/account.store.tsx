import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { applyForStore, getMyStore, type ApplyForStoreInput } from "@/lib/store-account.functions";
import { StoreShell } from "@/components/store/StoreShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/account/store")({
  head: () => ({
    meta: [
      { title: "SAKADA Store Account | De Silva Mini Mart" },
      {
        name: "description",
        content:
          "Apply for a SAKADA wholesale store account at De Silva Mini Mart and track your approval status.",
      },
      { property: "og:title", content: "SAKADA Store Account | De Silva Mini Mart" },
      { property: "og:description", content: "Wholesale store account application and status." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StoreAccountPage,
});

const STATUS_COPY: Record<string, { label: string; text: string }> = {
  pending: {
    label: "PENDING",
    text: "Your store application is waiting for admin approval. Regular pricing applies until it is approved.",
  },
  approved: {
    label: "SAKADA Active",
    text: "Wholesale pricing is enabled for your store and applied automatically at checkout.",
  },
  rejected: {
    label: "REJECTED",
    text: "Your store application was rejected. You may update the details below and resubmit.",
  },
  suspended: {
    label: "SUSPENDED",
    text: "SAKADA privilege is currently suspended. Please contact the mini mart for assistance.",
  },
};

const BUSINESS_TYPES = [
  "Sari-Sari Store",
  "Mini Mart",
  "Grocery Store",
  "Convenience Store",
  "Retail Store",
  "Restaurant / Food Business",
  "Canteen",
  "Bakery",
  "Pharmacy",
  "Other",
] as const;

function StoreAccountPage() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["my-store"], queryFn: () => getMyStore() });
  const store = data?.store ?? null;

  const [form, setForm] = React.useState<ApplyForStoreInput | null>(null);

  React.useEffect(() => {
    if (!form && !isLoading) {
      setForm({
        store_name: store?.store_name ?? "",
        store_address: store?.store_address ?? "",
        contact_number: store?.contact_number ?? "",
        business_type: store?.business_type ?? "",
        notes: store?.notes ?? "",
      });
    }
  }, [form, isLoading, store]);

  const submit = useMutation({
    mutationFn: (input: ApplyForStoreInput) => applyForStore({ data: input }),
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Store application submitted");
      void queryClient.invalidateQueries({ queryKey: ["my-store"] });
      void queryClient.invalidateQueries({ queryKey: ["storefront"] });
    },
    onError: () => toast.error("Could not submit your store application."),
  });

  const status = store?.sakada_status;
  const copy = status ? STATUS_COPY[status] : null;
  const locked = status === "suspended";
  const businessType = form?.business_type ?? "";
  const isOtherType =
    businessType.startsWith("Other") ||
    (businessType !== "" && !BUSINESS_TYPES.includes(businessType as (typeof BUSINESS_TYPES)[number]));

  return (
    <StoreShell>
      <div className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="font-display text-3xl font-700 text-primary">SAKADA store account</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          SAKADA is our wholesale privilege for approved store owners. Once approved, wholesale prices
          appear automatically while you shop.
        </p>

        <div className="mt-6 flex gap-2">
          <Button asChild variant="outline" className="rounded-full">
            <Link to="/account">Back to account</Link>
          </Button>
        </div>

        {isLoading || !form ? (
          <p className="mt-8 text-sm text-muted-foreground">Loading your store account…</p>
        ) : (
          <>
            {copy && (
              <div className="mt-6 rounded-2xl border border-border bg-card p-5">
                <div className="flex items-center gap-3">
                  <Badge
                    className={
                      status === "approved"
                        ? "bg-highlight text-highlight-foreground"
                        : status === "pending"
                          ? "bg-secondary text-secondary-foreground"
                          : "bg-destructive text-destructive-foreground"
                    }
                  >
                    {copy.label}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    Applied {store ? formatDateTime(store.applied_at) : "—"}
                  </span>
                </div>
                <p className="mt-3 text-sm text-muted-foreground">{copy.text}</p>
                {store?.review_note && (
                  <p className="mt-2 text-sm">
                    <span className="font-medium">Note from the store:</span> {store.review_note}
                  </p>
                )}
              </div>
            )}

            <form
              className="mt-6 space-y-5 rounded-2xl border border-border bg-card p-6"
              onSubmit={(e) => {
                e.preventDefault();
                submit.mutate(form);
              }}
            >
              <div>
                <Label htmlFor="s-name">Store name</Label>
                <Input
                  id="s-name"
                  required
                  value={form.store_name}
                  onChange={(e) => setForm({ ...form, store_name: e.target.value })}
                  placeholder="Dela Cruz Sari-Sari Store"
                />
              </div>
              <div>
                <Label htmlFor="s-address">Exact physical store address</Label>
                <Input
                  id="s-address"
                  required
                  value={form.store_address ?? ""}
                  onChange={(e) => setForm({ ...form, store_address: e.target.value })}
                  placeholder="Purok 3, Barangay Poblacion"
                />
              </div>
              <div>
                <Label htmlFor="s-contact">Contact number</Label>
                <Input
                  id="s-contact"
                  required
                  inputMode="tel"
                  value={form.contact_number ?? ""}
                  onChange={(e) => setForm({ ...form, contact_number: e.target.value })}
                  placeholder="09171234567"
                />
              </div>
              <div>
                <Label htmlFor="s-type">Business type</Label>
                <select
                  id="s-type"
                  required
                  className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={isOtherType ? "Other" : (form.business_type ?? "")}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      business_type: e.target.value === "Other" ? "Other: " : e.target.value,
                    })
                  }
                >
                  <option value="" disabled>
                    Select business type
                  </option>
                  {BUSINESS_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              {isOtherType && (
                <div>
                  <Label htmlFor="s-type-other">Specify business type</Label>
                  <Input
                    id="s-type-other"
                    required
                    value={(form.business_type ?? "").replace(/^Other:\s*/, "")}
                    onChange={(e) => setForm({ ...form, business_type: `Other: ${e.target.value}` })}
                    placeholder="Describe your business"
                  />
                </div>
              )}


              <div>
                <Label htmlFor="s-notes">Notes for the mini mart (optional)</Label>
                <Textarea
                  id="s-notes"
                  rows={3}
                  value={form.notes ?? ""}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Usual order volume, pickup schedule…"
                />
              </div>
              <Button type="submit" className="rounded-full" disabled={submit.isPending || locked}>
                {submit.isPending
                  ? "Submitting…"
                  : store
                    ? "Update application"
                    : "Apply for SAKADA"}
              </Button>
              {locked && (
                <p className="text-xs text-destructive">
                  Suspended accounts cannot be edited here.
                </p>
              )}
            </form>
          </>
        )}
      </div>
    </StoreShell>
  );
}
