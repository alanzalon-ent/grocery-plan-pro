import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { adjustStock, listAdjustments, listCatalog } from "@/lib/admin.functions";
import { formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/admin/inventory")({
  component: AdminInventory,
});

function AdminInventory() {
  const queryClient = useQueryClient();
  const catalog = useQuery({ queryKey: ["admin-catalog"], queryFn: () => listCatalog() });
  const adjustments = useQuery({
    queryKey: ["admin-adjustments"],
    queryFn: () => listAdjustments(),
  });

  const [term, setTerm] = React.useState("");
  const [amounts, setAmounts] = React.useState<Record<string, string>>({});

  const adjust = useMutation({
    mutationFn: (vars: { product_id: string; change: number }) => adjustStock({ data: vars }),
    onSuccess: (result, vars) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Stock updated");
      setAmounts((prev) => ({ ...prev, [vars.product_id]: "" }));
      void queryClient.invalidateQueries({ queryKey: ["admin-catalog"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-adjustments"] });
      void queryClient.invalidateQueries({ queryKey: ["storefront"] });
    },
    onError: () => toast.error("Could not adjust stock."),
  });

  const threshold = catalog.data?.lowStockThreshold ?? 5;
  const products = (catalog.data?.products ?? []).filter((p: any) => {
    const q = term.trim().toLowerCase();
    if (!q) return true;
    return `${p.name} ${p.sku}`.toLowerCase().includes(q);
  });

  const apply = (id: string, direction: 1 | -1) => {
    const raw = Number(amounts[id] ?? "");
    if (!Number.isFinite(raw) || raw <= 0) {
      toast.error("Enter a quantity first.");
      return;
    }
    adjust.mutate({ product_id: id, change: Math.round(raw) * direction });
  };

  return (
    <div>
      <h1 className="text-2xl font-700 text-primary">Inventory</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Adjust stock after deliveries, spoilage, or a stock count. Every change is logged.
      </p>

      <div className="mt-5">
        <Label htmlFor="inv-search" className="sr-only">
          Search products
        </Label>
        <Input
          id="inv-search"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Search products"
          className="max-w-sm"
        />
      </div>

      <div className="mt-4 overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-left">
            <tr>
              <th className="px-4 py-3 font-medium">Product</th>
              <th className="px-4 py-3 font-medium">On hand</th>
              <th className="px-4 py-3 font-medium">Adjust</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {products.map((product: any) => (
              <tr key={product.id}>
                <td className="px-4 py-3">
                  <span className="font-medium">{product.name}</span>
                  <span className="block text-xs text-muted-foreground">{product.sku}</span>
                </td>
                <td className="px-4 py-3">
                  {product.stock_qty}
                  {product.stock_qty <= threshold && (
                    <Badge className="ml-2 bg-highlight/20 text-highlight">Low</Badge>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-2">
                    <Input
                      type="number"
                      min="1"
                      className="w-24"
                      aria-label={`Adjustment quantity for ${product.name}`}
                      value={amounts[product.id] ?? ""}
                      onChange={(e) =>
                        setAmounts((prev) => ({ ...prev, [product.id]: e.target.value }))
                      }
                    />
                    <Button size="sm" variant="outline" onClick={() => apply(product.id, 1)}>
                      Add
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => apply(product.id, -1)}>
                      Remove
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="mt-10 text-lg">Recent adjustments</h2>
      <ul className="mt-3 divide-y divide-border rounded-2xl border border-border bg-card px-5">
        {(adjustments.data?.adjustments ?? []).map((entry: any) => (
          <li key={entry.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
            <span className="font-medium">{entry.products?.name ?? "Product"}</span>
            <span className={entry.change_qty > 0 ? "text-leaf" : "text-destructive"}>
              {entry.change_qty > 0 ? `+${entry.change_qty}` : entry.change_qty}
            </span>
            <span className="text-muted-foreground">{entry.reason}</span>
            {entry.note && <span className="text-muted-foreground">— {entry.note}</span>}
            <span className="ml-auto text-xs text-muted-foreground">
              {formatDateTime(entry.created_at)}
            </span>
          </li>
        ))}
        {(adjustments.data?.adjustments ?? []).length === 0 && (
          <li className="py-6 text-sm text-muted-foreground">No adjustments recorded yet.</li>
        )}
      </ul>
    </div>
  );
}
