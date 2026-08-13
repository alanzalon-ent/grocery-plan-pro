import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { deleteCategory, listCatalog, saveCategory, saveProduct } from "@/lib/admin.functions";
import { formatPeso, UNITS } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/admin/products")({
  component: AdminProducts,
});

type ProductForm = {
  id?: string;
  name: string;
  sku: string;
  barcode: string;
  category_id: string;
  description: string;
  price: string;
  cost_price: string;
  stock: string;
  unit: string;
  image_url: string;
  is_active: boolean;
};

const EMPTY: ProductForm = {
  name: "",
  sku: "",
  barcode: "",
  category_id: "",
  description: "",
  price: "0",
  cost_price: "0",
  stock: "0",
  unit: "pc",
  image_url: "",
  is_active: true,
};

function AdminProducts() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["admin-catalog"], queryFn: () => listCatalog() });
  const [term, setTerm] = React.useState("");
  const [form, setForm] = React.useState<ProductForm | null>(null);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-catalog"] });
    void queryClient.invalidateQueries({ queryKey: ["storefront"] });
  };

  const save = useMutation({
    mutationFn: (input: ProductForm) =>
      saveProduct({
        data: {
          ...(input.id ? { id: input.id } : {}),
          name: input.name.trim(),
          sku: input.sku.trim(),
          barcode: input.barcode.trim(),
          category_id: input.category_id || null,
          description: input.description.trim(),
          price_cents: Math.round(Number(input.price) * 100),
          cost_price_cents: Math.round(Number(input.cost_price) * 100),
          stock_qty: Math.round(Number(input.stock)),
          unit: input.unit,
          image_url: input.image_url.trim(),
          is_active: input.is_active,
        },
      }),
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Product saved");
      setForm(null);
      refresh();
    },
    onError: () => toast.error("Could not save the product."),
  });

  const products = (data?.products ?? []).filter((p: any) => {
    const q = term.trim().toLowerCase();
    if (!q) return true;
    return `${p.name} ${p.sku} ${p.barcode ?? ""}`.toLowerCase().includes(q);
  });

  const categories = data?.categories ?? [];
  const threshold = data?.lowStockThreshold ?? 5;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-700 text-primary">Catalog</h1>
        <Button onClick={() => setForm({ ...EMPTY })}>Add product</Button>
      </div>

      <Tabs defaultValue="products" className="mt-6">
        <TabsList>
          <TabsTrigger value="products">Products</TabsTrigger>
          <TabsTrigger value="categories">Categories</TabsTrigger>
        </TabsList>

        <TabsContent value="products" className="mt-4">
          <Input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Search products by name, SKU or barcode"
            className="max-w-sm"
          />
          {isLoading ? (
            <p className="mt-6 text-sm text-muted-foreground">Loading catalog…</p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-2xl border border-border bg-card">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left">
                  <tr>
                    <th className="px-4 py-3 font-medium">Product</th>
                    <th className="px-4 py-3 font-medium">SKU</th>
                    <th className="px-4 py-3 font-medium">Price</th>
                    <th className="px-4 py-3 font-medium">Cost</th>
                    <th className="px-4 py-3 font-medium">Stock</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {products.map((product: any) => (
                    <tr key={product.id}>
                      <td className="px-4 py-3 font-medium">{product.name}</td>
                      <td className="px-4 py-3 text-muted-foreground">{product.sku}</td>
                      <td className="px-4 py-3">{formatPeso(product.price_cents)}</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {formatPeso(product.cost_price_cents)}
                      </td>
                      <td className="px-4 py-3">
                        {product.stock_qty}
                        {product.stock_qty <= threshold && (
                          <Badge className="ml-2 bg-highlight/20 text-highlight">Low</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {product.is_active ? (
                          <Badge variant="secondary">Active</Badge>
                        ) : (
                          <Badge variant="outline">Hidden</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setForm({
                              id: product.id,
                              name: product.name,
                              sku: product.sku,
                              barcode: product.barcode ?? "",
                              category_id: product.category_id ?? "",
                              description: product.description ?? "",
                              price: (product.price_cents / 100).toFixed(2),
                              cost_price: (product.cost_price_cents / 100).toFixed(2),
                              stock: String(product.stock_qty),
                              unit: product.unit,
                              image_url: product.image_url ?? "",
                              is_active: product.is_active,
                            })
                          }
                        >
                          Edit
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="categories" className="mt-4">
          <CategoryManager categories={categories} onChanged={refresh} />
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(form)} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{form?.id ? "Edit product" : "Add product"}</DialogTitle>
            <DialogDescription>
              Cost price is internal and never shown to customers.
            </DialogDescription>
          </DialogHeader>
          {form && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                save.mutate(form);
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Label htmlFor="p-name">Name</Label>
                  <Input
                    id="p-name"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="p-sku">SKU</Label>
                  <Input
                    id="p-sku"
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="p-barcode">Barcode</Label>
                  <Input
                    id="p-barcode"
                    value={form.barcode}
                    onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Category</Label>
                  <Select
                    value={form.category_id || "none"}
                    onValueChange={(value) =>
                      setForm({ ...form, category_id: value === "none" ? "" : value })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Uncategorised" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Uncategorised</SelectItem>
                      {categories.map((c: any) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Unit</Label>
                  <Select value={form.unit} onValueChange={(value) => setForm({ ...form, unit: value })}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {UNITS.map((unit) => (
                        <SelectItem key={unit} value={unit}>
                          {unit}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="p-price">Selling price (₱)</Label>
                  <Input
                    id="p-price"
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="p-cost">Cost price (₱)</Label>
                  <Input
                    id="p-cost"
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.cost_price}
                    onChange={(e) => setForm({ ...form, cost_price: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="p-stock">Stock on hand</Label>
                  <Input
                    id="p-stock"
                    type="number"
                    min="0"
                    value={form.stock}
                    onChange={(e) => setForm({ ...form, stock: e.target.value })}
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="p-image">Image URL</Label>
                  <Input
                    id="p-image"
                    value={form.image_url}
                    onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                    placeholder="https://…"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="p-desc">Description</Label>
                  <Textarea
                    id="p-desc"
                    rows={3}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                  />
                </div>
                <div className="flex items-center gap-3 sm:col-span-2">
                  <Switch
                    id="p-active"
                    checked={form.is_active}
                    onCheckedChange={(checked) => setForm({ ...form, is_active: checked })}
                  />
                  <Label htmlFor="p-active">Visible in the storefront</Label>
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={save.isPending}>
                {save.isPending ? "Saving…" : "Save product"}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CategoryManager({ categories, onChanged }: { categories: any[]; onChanged: () => void }) {
  const [name, setName] = React.useState("");

  const create = useMutation({
    mutationFn: () =>
      saveCategory({ data: { name: name.trim(), sort_order: categories.length + 1, is_active: true } }),
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setName("");
      toast.success("Category added");
      onChanged();
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteCategory({ data: { id } }),
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Category removed");
      onChanged();
    },
  });

  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim().length >= 2) create.mutate();
        }}
      >
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New category name" />
        <Button type="submit" disabled={create.isPending}>
          Add
        </Button>
      </form>
      <ul className="mt-4 divide-y divide-border">
        {categories.map((category) => (
          <li key={category.id} className="flex items-center gap-3 py-2.5 text-sm">
            <span className="font-medium">{category.name}</span>
            <span className="text-xs text-muted-foreground">/{category.slug}</span>
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto text-destructive"
              disabled={remove.isPending}
              onClick={() => remove.mutate(category.id)}
            >
              Delete
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
