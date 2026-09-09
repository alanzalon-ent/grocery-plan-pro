import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, Printer } from "lucide-react";
import { AdminOnly } from "./admin";

export const Route = createFileRoute("/_authenticated/admin/menu")({
  head: () => ({
    meta: [
      { title: "Admin Menu | De Silva Mini Mart" },
      { name: "description", content: "Management tools for De Silva Mini Mart admins." },
      { property: "og:title", content: "Admin Menu | De Silva Mini Mart" },
      { property: "og:description", content: "Internal management menu." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <AdminOnly>
      <AdminMenu />
    </AdminOnly>
  ),
});

type Item = { label: string; to?: string; hint?: string; soon?: boolean };

const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Products",
    items: [
      { label: "Products & categories", to: "/admin/products", hint: "Add, edit and price products" },
      { label: "Import / export Excel", to: "/admin/data", hint: "Bulk update and data quality" },
    ],
  },
  {
    title: "Stores & SAKADA",
    items: [
      { label: "Applications & stores", to: "/admin/stores", hint: "Approve, reject or suspend" },
    ],
  },
  {
    title: "Store",
    items: [
      { label: "Access management", to: "/admin/access", hint: "Set accounts as customer, staff or admin" },
      { label: "Customer management", to: "/admin/customers", hint: "Search customers and delete accounts" },

      { label: "Store settings", to: "/admin/settings", hint: "Store details and admin access" },
      { label: "Completed orders", to: "/admin/completed", hint: "History and reprints" },
    ],
  },
  {
    title: "Printer",
    items: [
      { label: "Printer settings", to: "/admin/printer", hint: "Paper size, auto print, test print" },
    ],
  },
];

function Row({ item }: { item: Item }) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{item.label}</span>
        {item.hint && <span className="block text-xs text-muted-foreground">{item.hint}</span>}
      </span>
      {!item.soon && <ChevronRight className="size-4 shrink-0 text-muted-foreground" />}
    </>
  );
  if (item.soon || !item.to) {
    return <div className="flex items-center gap-3 px-4 py-3 opacity-60">{body}</div>;
  }
  return (
    <Link to={item.to} className="flex items-center gap-3 px-4 py-3 hover:bg-accent/50">
      {body}
    </Link>
  );
}

function AdminMenu() {
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="font-display text-xl font-700 text-primary">Settings & menu</h1>
      {GROUPS.map((group) => (
        <section key={group.title}>
          <h2 className="px-1 text-xs font-700 tracking-wide text-muted-foreground uppercase">
            {group.title === "Printer" ? (
              <span className="flex items-center gap-1.5">
                <Printer className="size-3.5" /> {group.title}
              </span>
            ) : (
              group.title
            )}
          </h2>
          <div className="mt-2 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {group.items.map((item) => (
              <Row key={item.label} item={item} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
