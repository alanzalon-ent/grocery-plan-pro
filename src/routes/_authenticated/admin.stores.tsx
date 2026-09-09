import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { deleteStore, listStores, reviewStore, type AdminStore } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/format";
import { DangerDeleteDialog } from "@/components/store/DangerDeleteDialog";
import { useStaffRole } from "./admin";

export const Route = createFileRoute("/_authenticated/admin/stores")({
  component: AdminStoresPage,
});

const FILTERS = ["pending", "approved", "rejected", "suspended", "all"] as const;

function statusClass(status: AdminStore["sakada_status"]) {
  if (status === "approved") return "bg-highlight text-highlight-foreground";
  if (status === "pending") return "bg-secondary text-secondary-foreground";
  return "bg-destructive text-destructive-foreground";
}

function AdminStoresPage() {
  const queryClient = useQueryClient();
  const { isAdmin } = useStaffRole();
  const { data, isLoading } = useQuery({ queryKey: ["admin-stores"], queryFn: () => listStores() });
  const [filter, setFilter] = React.useState<(typeof FILTERS)[number]>("pending");
  const [notes, setNotes] = React.useState<Record<string, string>>({});
  const [target, setTarget] = React.useState<AdminStore | null>(null);

  const remove = useMutation({
    mutationFn: (id: string) => deleteStore({ data: { id } }),
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Store deleted. The customer can apply again anytime.");
      setTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-stores"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-deletion-history"] });
    },
    onError: () => toast.error("Could not delete that store. Please try again."),
  });


  const review = useMutation({
    mutationFn: (input: { id: string; status: string; note?: string }) => reviewStore({ data: input }),
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Store account updated");
      void queryClient.invalidateQueries({ queryKey: ["admin-stores"] });
    },
    onError: () => toast.error("Could not update that store."),
  });

  const stores = (data?.stores ?? []).filter(
    (s) => filter === "all" || s.sakada_status === filter,
  );

  return (
    <div>
      <h1 className="font-display text-2xl font-700 text-primary">SAKADA store accounts</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Approve store accounts to unlock wholesale SAKADA pricing for that customer.
      </p>

      <div className="mt-5 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Button
            key={f}
            size="sm"
            variant={filter === f ? "default" : "outline"}
            className="rounded-full capitalize"
            onClick={() => setFilter(f)}
          >
            {f}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <p className="mt-8 text-sm text-muted-foreground">Loading store accounts…</p>
      ) : stores.length === 0 ? (
        <p className="mt-8 text-sm text-muted-foreground">No store accounts in this list.</p>
      ) : (
        <div className="mt-6 space-y-4">
          {stores.map((store) => (
            <div key={store.id} className="rounded-2xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-display text-lg font-700">{store.store_name}</span>
                <Badge className={statusClass(store.sakada_status)}>{store.sakada_status}</Badge>
                <span className="ml-auto text-xs text-muted-foreground">
                  Applied {formatDateTime(store.applied_at)}
                </span>
              </div>
              <dl className="mt-3 grid gap-1 text-sm text-muted-foreground sm:grid-cols-2">
                <div>Owner: {store.owner_name ?? "—"}</div>
                <div>Mobile: {store.owner_mobile ?? store.contact_number ?? "—"}</div>
                <div>Email: {store.owner_email ?? "—"}</div>
                <div>Address: {store.store_address ?? "—"}</div>
                <div>Contact: {store.contact_number ?? "—"}</div>
                <div>Business type: {store.business_type ?? "—"}</div>
                <div>
                  Reviewed: {store.reviewed_at ? formatDateTime(store.reviewed_at) : "—"}
                </div>
              </dl>
              {store.notes && <p className="mt-2 text-sm">Customer notes: {store.notes}</p>}
              {store.review_note && (
                <p className="mt-1 text-sm">Review note: {store.review_note}</p>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Input
                  className="max-w-xs"
                  placeholder="Review note (optional)"
                  value={notes[store.id] ?? ""}
                  onChange={(e) => setNotes({ ...notes, [store.id]: e.target.value })}
                />
                {(["approved", "rejected", "suspended", "pending"] as const)
                  .filter((s) => s !== store.sakada_status)
                  .map((s) => (
                    <Button
                      key={s}
                      size="sm"
                      variant={s === "approved" ? "default" : "outline"}
                      className="rounded-full capitalize"
                      disabled={review.isPending}
                      onClick={() =>
                        review.mutate({ id: store.id, status: s, note: notes[store.id] ?? "" })
                      }
                    >
                      {s === "approved"
                        ? store.sakada_status === "suspended" || store.sakada_status === "rejected"
                          ? "Reactivate"
                          : "Approve"
                        : s}
                    </Button>
                  ))}
                {isAdmin && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="ml-auto gap-1.5 rounded-full text-destructive"
                    aria-label={`Delete ${store.store_name}`}
                    disabled={remove.isPending}
                    onClick={() => setTarget(store)}
                  >
                    <Trash2 className="size-4" /> Delete
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <DangerDeleteDialog
        open={Boolean(target)}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
        title="Delete this store application?"
        targetName={target ? `${target.store_name}${target.owner_name ? ` · ${target.owner_name}` : ""}` : ""}
        description={
          <p>
            The store record and its SAKADA approval will be removed right away, so this customer
            goes back to regular pricing and can submit a new application. Their login account stays,
            and past orders keep the store name saved on the receipt.
          </p>
        }
        confirmLabel="Delete store"
        busy={remove.isPending}
        onConfirm={() => {
          if (!target || remove.isPending) return;
          remove.mutate(target.id);
        }}
      />
    </div>
  );
}

