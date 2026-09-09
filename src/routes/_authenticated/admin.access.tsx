import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { listAccounts, setUserRole, type AccountRow } from "@/lib/admin.functions";
import { formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AdminOnly } from "./admin";

export const Route = createFileRoute("/_authenticated/admin/access")({
  head: () => ({
    meta: [
      { title: "Access Management | De Silva Mini Mart Admin" },
      { name: "description", content: "Assign customer, staff or admin access for De Silva Mini Mart accounts." },
      { property: "og:title", content: "Access Management | De Silva Mini Mart Admin" },
      { property: "og:description", content: "Admin-only account role management." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <AdminOnly>
      <AccessManagement />
    </AdminOnly>
  ),
});

const ROLE_LABEL: Record<string, string> = {
  admin: "Admin",
  staff: "Staff",
  customer: "Customer",
};

function RoleBadge({ role }: { role: string }) {
  const tone =
    role === "admin"
      ? "bg-primary text-primary-foreground"
      : role === "staff"
        ? "bg-orange-500 text-white"
        : "bg-muted text-muted-foreground";
  return <Badge className={`${tone} rounded-full px-2.5`}>{ROLE_LABEL[role] ?? role}</Badge>;
}

function AccessManagement() {
  const queryClient = useQueryClient();
  const [search, setSearch] = React.useState("");
  const [term, setTerm] = React.useState("");
  const [pending, setPending] = React.useState<{ account: AccountRow; role: string } | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin-accounts", term],
    queryFn: () => listAccounts({ data: { search: term } }),
    retry: false,
  });

  const change = useMutation({
    mutationFn: (input: { userId: string; role: string }) => setUserRole({ data: input }),
    onSuccess: (res) => {
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Access updated.");
      setPending(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-accounts"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-session"] });
    },
    onError: () => toast.error("Could not update that account."),
  });

  const accounts = data?.accounts ?? [];
  const changes = data?.changes ?? [];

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
          <ShieldCheck className="size-5" /> Access management
        </h1>
        <p className="text-sm text-muted-foreground">
          Set each account as Customer, Staff or Admin. Only admins can change roles, nobody can
          change their own, and the last admin is protected.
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
        {accounts.map((account) => (
          <div key={account.user_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{account.label}</p>
              <p className="truncate text-xs text-muted-foreground">
                {account.email ?? "No email"}
                {account.mobile ? ` · ${account.mobile}` : ""}
              </p>
            </div>
            <RoleBadge role={account.role} />
            <Select
              value={account.role}
              disabled={account.is_self || change.isPending}
              onValueChange={(value) => {
                if (value === account.role) return;
                setPending({ account, role: value });
              }}
            >
              <SelectTrigger className="h-11 w-[9.5rem]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="customer">Customer</SelectItem>
                <SelectItem value="staff">Staff</SelectItem>
                <SelectItem value="admin">Admin</SelectItem>
              </SelectContent>
            </Select>
          </div>
        ))}
        {!isLoading && accounts.length === 0 && (
          <p className="px-4 py-6 text-sm text-muted-foreground">No accounts found.</p>
        )}
      </div>

      <section>
        <h2 className="px-1 text-xs font-700 tracking-wide text-muted-foreground uppercase">
          Recent role changes
        </h2>
        <div className="mt-2 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {changes.map((row) => (
            <div key={row.id} className="px-4 py-2.5 text-xs">
              <p className="font-medium">
                {row.target_email ?? "Account"}: {ROLE_LABEL[row.previous_role] ?? row.previous_role} →{" "}
                {ROLE_LABEL[row.new_role] ?? row.new_role}
              </p>
              <p className="text-muted-foreground">
                {formatDateTime(row.created_at)}
                {row.changed_by_email ? ` · by ${row.changed_by_email}` : ""}
              </p>
            </div>
          ))}
          {changes.length === 0 && (
            <p className="px-4 py-4 text-xs text-muted-foreground">No role changes recorded yet.</p>
          )}
        </div>
      </section>

      <AlertDialog
        open={Boolean(pending)}
        onOpenChange={(open) => {
          if (!open && !change.isPending) setPending(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Change access?</AlertDialogTitle>
            <AlertDialogDescription>
              {pending
                ? `${pending.account.label} will become ${ROLE_LABEL[pending.role]}. ${
                    pending.role === "admin"
                      ? "Admins can manage everything, including other accounts."
                      : pending.role === "staff"
                        ? "Staff can handle orders, products and SAKADA applications only."
                        : "This account will only see the shopping app."
                  }`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={change.isPending}>Keep as is</AlertDialogCancel>
            <AlertDialogAction
              disabled={change.isPending}
              onClick={() => {
                if (!pending || change.isPending) return;
                change.mutate({ userId: pending.account.user_id, role: pending.role });
              }}
            >
              {change.isPending ? "Saving…" : "Yes, change access"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
