import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Trash2, Users } from "lucide-react";
import {
  deleteCustomer,
  listAccounts,
  listDeletionHistory,
  type AccountRow,
} from "@/lib/admin.functions";
import { formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DangerDeleteDialog } from "@/components/store/DangerDeleteDialog";
import { AdminOnly } from "./admin";

export const Route = createFileRoute("/_authenticated/admin/customers")({
  head: () => ({
    meta: [
      { title: "Customer Management | De Silva Mini Mart Admin" },
      {
        name: "description",
        content: "Search customer accounts and remove them so they can register again.",
      },
      { property: "og:title", content: "Customer Management | De Silva Mini Mart Admin" },
      { property: "og:description", content: "Admin-only customer account management." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <AdminOnly>
      <CustomerManagement />
    </AdminOnly>
  ),
});

function CustomerManagement() {
  const queryClient = useQueryClient();
  const [search, setSearch] = React.useState("");
  const [term, setTerm] = React.useState("");
  const [target, setTarget] = React.useState<AccountRow | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin-accounts", term],
    queryFn: () => listAccounts({ data: { search: term } }),
    retry: false,
  });

  const history = useQuery({
    queryKey: ["admin-deletion-history"],
    queryFn: () => listDeletionHistory(),
    retry: false,
  });

  const remove = useMutation({
    mutationFn: (userId: string) => deleteCustomer({ data: { userId } }),
    onSuccess: (res) => {
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Customer deleted. They can sign up again with the same number or email.");
      setTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-accounts"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-stores"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-deletion-history"] });
    },
    onError: () => toast.error("Could not delete that customer. Please try again."),
  });

  const accounts = data?.accounts ?? [];

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="sm" className="gap-1.5 px-2">
          <Link to="/admin/menu">
            <ArrowLeft className="size-4" /> Back
          </Link>
        </Button>
      </div>

      <header>
        <h1 className="flex items-center gap-2 font-display text-xl font-700 text-primary">
          <Users className="size-5" /> Customer management
        </h1>
        <p className="text-sm text-muted-foreground">
          Search by name, email or mobile. Deleting a customer removes their login and profile so the
          same person can register again. Their past orders and receipts are kept.
        </p>
      </header>

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setTerm(search.trim());
        }}
      >
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search name, email or mobile"
          className="h-11"
        />
        <Button type="submit" className="h-11 rounded-full px-5">
          Search
        </Button>
      </form>

      {isLoading && <p className="text-sm text-muted-foreground">Loading accounts…</p>}
      {isError && <p className="text-sm text-destructive">Could not load accounts.</p>}

      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {accounts.map((account) => {
          const locked = account.role !== "customer" || account.is_self;
          return (
            <div key={account.user_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{account.label}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {account.email ?? "No email"}
                  {account.mobile ? ` · ${account.mobile}` : ""}
                </p>
              </div>
              {account.role !== "customer" && (
                <Badge className="rounded-full bg-muted px-2.5 text-muted-foreground capitalize">
                  {account.role}
                </Badge>
              )}
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 rounded-full text-destructive"
                disabled={locked || remove.isPending}
                onClick={() => setTarget(account)}
                aria-label={`Delete ${account.label}`}
              >
                <Trash2 className="size-4" /> Delete
              </Button>
            </div>
          );
        })}
        {!isLoading && accounts.length === 0 && (
          <p className="px-4 py-6 text-sm text-muted-foreground">No accounts found.</p>
        )}
      </div>

      <section>
        <h2 className="px-1 text-xs font-700 tracking-wide text-muted-foreground uppercase">
          Recent deletions
        </h2>
        <div className="mt-2 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {(history.data?.entries ?? []).map((row) => (
            <div key={row.id} className="px-4 py-2.5 text-xs">
              <p className="font-medium">
                {row.target_type === "store" ? "Store" : "Customer"} removed: {row.target_label ?? "—"}
              </p>
              <p className="text-muted-foreground">
                {formatDateTime(row.created_at)}
                {row.actor_email ? ` · by ${row.actor_email}` : ""}
              </p>
            </div>
          ))}
          {(history.data?.entries ?? []).length === 0 && (
            <p className="px-4 py-4 text-xs text-muted-foreground">No deletions recorded yet.</p>
          )}
        </div>
      </section>

      <DangerDeleteDialog
        open={Boolean(target)}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
        title="Delete this customer?"
        targetName={
          target
            ? `${target.label}${target.email ? ` · ${target.email}` : ""}${target.mobile ? ` · ${target.mobile}` : ""}`
            : ""
        }
        description={
          <p>
            Their login, profile, saved devices, notifications and any SAKADA store application will
            be removed, so the same email or mobile can be used to sign up again. Past orders,
            receipts and totals stay in your records under the name saved on the order.
          </p>
        }
        confirmLabel="Delete customer"
        busy={remove.isPending}
        onConfirm={() => {
          if (!target || remove.isPending) return;
          remove.mutate(target.user_id);
        }}
      />
    </div>
  );
}
