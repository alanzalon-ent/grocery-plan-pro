import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  deleteCategory,
  deleteProducts,
  listCatalog,
  listStrongDuplicates,
  saveCategory,
  saveProduct,
} from "@/lib/admin.functions";
import { formatPeso } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Camera, Loader2, Trash2, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useStaffRole } from "./admin";

export const Route = createFileRoute("/_authenticated/admin/products")({
  component: AdminProducts,
});

type ProductForm = {
  id?: string;
  name: string;
  category_id: string;
  price: string;
  sakada_price: string;
  image_url: string;
  is_active: boolean;
};

const EMPTY: ProductForm = {
  name: "",
  category_id: "",
  price: "0",
  sakada_price: "",
  image_url: "",
  is_active: true,
};

type DeleteTarget = { ids: string[]; names: string[]; single?: any };

function formatDate(value?: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString();
}

function AdminProducts() {
  const { isAdmin } = useStaffRole();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["admin-catalog"], queryFn: () => listCatalog() });
  const [term, setTerm] = React.useState("");
  const [form, setForm] = React.useState<ProductForm | null>(null);
  const [selected, setSelected] = React.useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = React.useState<DeleteTarget | null>(null);
  const [uploadingImage, setUploadingImage] = React.useState(false);
  const uploadInputRef = React.useRef<HTMLInputElement>(null);
  const cameraInputRef = React.useRef<HTMLInputElement>(null);

  const handleImageFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Image is too large. Please use one under 10 MB.");
      return;
    }
    const ext =
      file.name
        .split(".")
        .pop()
        ?.toLowerCase()
        .replace(/[^a-z0-9]/g, "") ||
      file.type.split("/").pop()?.replace(/[^a-z0-9]/g, "") ||
      "jpg";
    const unique =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2);
    const path = `products/${Date.now()}-${unique}.${ext}`;
    setUploadingImage(true);
    try {
      const { error } = await supabase.storage
        .from("product-images")
        .upload(path, file, { cacheControl: "3600", upsert: false, contentType: file.type });
      if (error) throw error;
      const { data } = supabase.storage.from("product-images").getPublicUrl(path);
      setForm((prev) => (prev ? { ...prev, image_url: data.publicUrl } : prev));
      toast.success("Image uploaded");
    } catch (error) {
      console.error(error);
      toast.error("Could not upload the image. Please try again.");
    } finally {
      setUploadingImage(false);
    }
  };

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-catalog"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-strong-duplicates"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-duplicates"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-quality"] });
    void queryClient.invalidateQueries({ queryKey: ["storefront"] });
  };

  const save = useMutation({
    mutationFn: (input: ProductForm) =>
      saveProduct({
        data: {
          ...(input.id ? { id: input.id } : {}),
          name: input.name.trim(),
          category_id: input.category_id || null,
          price_cents: Math.round(Number(input.price) * 100),
          sakada_price_cents:
            input.sakada_price.trim() === "" ? null : Math.round(Number(input.sakada_price) * 100),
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

  const remove = useMutation({
    mutationFn: (ids: string[]) => deleteProducts({ data: { ids } }),
    onSuccess: (result, ids) => {
      if (!result.ok) {
        toast.error(result.error || "Could not delete.");
        return;
      }
      if (result.deleted === 0) {
        toast.error("Nothing was deleted. They may already be gone.");
      } else if (result.failed.length > 0) {
        toast.warning(`${result.deleted} deleted, ${result.failed.length} could not be deleted.`);
      } else {
        toast.success(result.deleted === 1 ? "Product deleted" : `${result.deleted} products deleted`);
      }
      setSelected((prev) => prev.filter((id) => !ids.includes(id) || result.failed.includes(id)));
      setDeleteTarget(null);
      refresh();
    },
    onError: () => toast.error("Could not delete. Please try again."),
  });

  const products = ((data?.products ?? []) as any[]).filter((p: any) => {
    const q = term.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      (p.product_code ?? "").toLowerCase().includes(q) ||
      (p.barcode ?? "").toLowerCase().includes(q)
    );
  });

  const categories = data?.categories ?? [];
  const visibleIds = products.map((p: any) => p.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.includes(id));
  const selectedNames = ((data?.products ?? []) as any[])
    .filter((p: any) => selected.includes(p.id))
    .map((p: any) => p.name);

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <div className="pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-700 text-primary">Catalog</h1>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link to="/admin/data">Export to Excel</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/admin/data">Import from Excel</Link>
          </Button>
          <Button onClick={() => setForm({ ...EMPTY })}>Add product</Button>
        </div>
      </div>

      <Tabs defaultValue="products" className="mt-6">
        <TabsList className="flex-wrap">
          <TabsTrigger value="products">Products</TabsTrigger>
          {isAdmin && <TabsTrigger value="categories">Categories</TabsTrigger>}
          {isAdmin && <TabsTrigger value="duplicates">Review duplicates</TabsTrigger>}
        </TabsList>

        <TabsContent value="products" className="mt-4">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Search by name, product ID or barcode"
              className="max-w-sm"
            />
            <span className="text-xs text-muted-foreground">{products.length} shown</span>
          </div>

          {isLoading ? (
            <p className="mt-6 text-sm text-muted-foreground">Loading catalog…</p>
          ) : (
            <>
              <label className="mt-3 flex items-center gap-2 text-sm">
                <Checkbox
                  checked={allVisibleSelected}
                  onCheckedChange={(checked) =>
                    setSelected((prev) =>
                      checked
                        ? Array.from(new Set([...prev, ...visibleIds]))
                        : prev.filter((id) => !visibleIds.includes(id)),
                    )
                  }
                />
                Select all shown
              </label>

              <div className="mt-3 overflow-x-auto rounded-2xl border border-border bg-card">
                <table className="w-full text-sm">
                  <thead className="bg-muted/60 text-left">
                    <tr>
                      <th className="w-10 px-3 py-3" />
                      <th className="px-3 py-3 font-medium">Product</th>
                      <th className="hidden px-3 py-3 font-medium sm:table-cell">Price</th>
                      <th className="hidden px-3 py-3 font-medium md:table-cell">SAKADA</th>
                      <th className="hidden px-3 py-3 font-medium md:table-cell">Status</th>
                      <th className="px-3 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {products.map((product: any) => (
                      <tr key={product.id}>
                        <td className="px-3 py-3 align-top">
                          <Checkbox
                            checked={selected.includes(product.id)}
                            onCheckedChange={() => toggle(product.id)}
                            aria-label={`Select ${product.name}`}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-medium">{product.name}</p>
                          <p className="text-xs text-muted-foreground">
                            ID {product.product_code ?? "—"} · Barcode {product.barcode ?? "—"}
                          </p>
                          <p className="text-xs text-muted-foreground sm:hidden">
                            {formatPeso(product.price_cents)}
                            {product.is_active ? "" : " · hidden"}
                          </p>
                        </td>
                        <td className="hidden px-3 py-3 sm:table-cell">
                          {formatPeso(product.price_cents)}
                        </td>
                        <td className="hidden px-3 py-3 text-muted-foreground md:table-cell">
                          {product.sakada_price_cents == null
                            ? "—"
                            : formatPeso(product.sakada_price_cents)}
                        </td>
                        <td className="hidden px-3 py-3 md:table-cell">
                          {product.is_active ? (
                            <Badge variant="secondary">Active</Badge>
                          ) : (
                            <Badge variant="outline">Hidden</Badge>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setForm({
                                  id: product.id,
                                  name: product.name,
                                  category_id: product.category_id ?? "",
                                  price: (product.price_cents / 100).toFixed(2),
                                  sakada_price:
                                    product.sakada_price_cents == null
                                      ? ""
                                      : (product.sakada_price_cents / 100).toFixed(2),
                                  image_url: product.image_url ?? "",
                                  is_active: product.is_active,
                                })
                              }
                            >
                              Edit
                            </Button>
                            {isAdmin && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-destructive"
                                onClick={() =>
                                  setDeleteTarget({
                                    ids: [product.id],
                                    names: [product.name],
                                    single: product,
                                  })
                                }
                              >
                                Delete
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </TabsContent>

        {isAdmin && (
          <TabsContent value="categories" className="mt-4">
            <CategoryManager categories={categories} onChanged={refresh} />
          </TabsContent>
        )}

        {isAdmin && (
          <TabsContent value="duplicates" className="mt-4">
            <DuplicateReview
              onDelete={(ids, names) => setDeleteTarget({ ids, names })}
              busy={remove.isPending}
            />
          </TabsContent>
        )}
      </Tabs>

      {isAdmin && selected.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 p-3 backdrop-blur">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2">
            <span className="text-sm">{selected.length} selected</span>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
                Clear
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={remove.isPending}
                onClick={() => setDeleteTarget({ ids: selected, names: selectedNames })}
              >
                Delete selected
              </Button>
            </div>
          </div>
        </div>
      )}

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent className="max-h-[85vh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deleteTarget && deleteTarget.ids.length > 1
                ? `Delete ${deleteTarget.ids.length} products?`
                : "Delete this product?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              This removes the product from the active catalog and the storefront. Past orders and
              receipts keep their saved product details and are not changed.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {deleteTarget?.single && (
            <div className="rounded-xl border border-border p-3 text-sm">
              <p className="font-medium">{deleteTarget.single.name}</p>
              <p className="text-xs text-muted-foreground">
                Product ID: {deleteTarget.single.product_code ?? "—"}
              </p>
              <p className="text-xs text-muted-foreground">
                Barcode: {deleteTarget.single.barcode ?? "—"}
              </p>
            </div>
          )}

          {deleteTarget && deleteTarget.ids.length > 1 && (
            <div className="max-h-48 overflow-y-auto rounded-xl border border-border p-3">
              <ul className="space-y-1 text-xs text-muted-foreground">
                {deleteTarget.names.map((name, i) => (
                  <li key={`${name}-${i}`} className="break-words">
                    {name}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (remove.isPending || !deleteTarget) return;
                remove.mutate(deleteTarget.ids);
              }}
            >
              {remove.isPending
                ? "Deleting…"
                : deleteTarget && deleteTarget.ids.length > 1
                  ? `Delete ${deleteTarget.ids.length} products`
                  : "Delete product"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={Boolean(form)} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{form?.id ? "Edit product" : "Add product"}</DialogTitle>
            <DialogDescription>
              The SAKADA price is internal and only shown to approved store accounts.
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
                <div className="sm:col-span-2">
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
                  <Label htmlFor="p-sakada">SAKADA price (₱)</Label>
                  <Input
                    id="p-sakada"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Same as selling price"
                    value={form.sakada_price}
                    onChange={(e) => setForm({ ...form, sakada_price: e.target.value })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label>Product image</Label>
                  {form.image_url ? (
                    <div className="mt-2 overflow-hidden rounded-xl border border-border bg-muted/40">
                      <img
                        src={form.image_url}
                        alt="Product preview"
                        className="h-40 w-full object-contain"
                      />
                    </div>
                  ) : (
                    <div className="mt-2 flex h-32 items-center justify-center rounded-xl border border-dashed border-border bg-muted/40 text-sm text-muted-foreground">
                      No image yet
                    </div>
                  )}
                  <input
                    ref={uploadInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      void handleImageFile(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      void handleImageFile(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={uploadingImage}
                      onClick={() => uploadInputRef.current?.click()}
                    >
                      {uploadingImage ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Upload className="mr-2 h-4 w-4" />
                      )}
                      {uploadingImage ? "Uploading…" : "Upload image"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={uploadingImage}
                      onClick={() => cameraInputRef.current?.click()}
                    >
                      <Camera className="mr-2 h-4 w-4" />
                      Take photo
                    </Button>
                    {form.image_url && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="text-destructive"
                        disabled={uploadingImage}
                        onClick={() => setForm({ ...form, image_url: "" })}
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
                        Remove image
                      </Button>
                    )}
                  </div>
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
              <Button type="submit" className="w-full" disabled={save.isPending || uploadingImage}>
                {save.isPending ? "Saving…" : uploadingImage ? "Uploading image…" : "Save product"}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DuplicateReview({
  onDelete,
  busy,
}: {
  onDelete: (ids: string[], names: string[]) => void;
  busy: boolean;
}) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin-strong-duplicates"],
    queryFn: () => listStrongDuplicates(),
  });
  const [picked, setPicked] = React.useState<string[]>([]);

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Checking for duplicates…</p>;
  }
  if (isError) {
    return (
      <div className="text-sm">
        <p className="text-destructive">Could not build the duplicate report.</p>
        <Button variant="outline" size="sm" className="mt-2" onClick={() => void refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  const groups = data?.groups ?? [];
  if (groups.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card p-5 text-sm">
        <p className="font-medium">No exact duplicates found</p>
        <p className="mt-1 text-muted-foreground">
          Products that only share a name are treated as normal variants and are not listed here.
        </p>
      </div>
    );
  }

  const toggle = (id: string) =>
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const allItems = groups.flatMap((g) => g.items);
  const pickedNames = allItems.filter((i) => picked.includes(i.id)).map((i) => i.name);

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {groups.length} duplicate group(s). Matched by the same Product ID, or the same barcode with
        an identical name. Tick the copies you want to remove — nothing is deleted automatically.
      </p>

      {groups.map((group) => (
        <div key={group.key} className="rounded-2xl border border-border bg-card p-3">
          <p className="text-sm font-medium">
            {group.items[0]?.name ?? "Duplicate"} — {group.count} copies
          </p>
          <p className="text-xs text-muted-foreground">
            Matched by {group.reason === "product_code" ? "Product ID" : "barcode + name"}
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[560px] text-xs">
              <thead className="text-left text-muted-foreground">
                <tr>
                  <th className="w-8 py-1" />
                  <th className="py-1">Name</th>
                  <th className="py-1">ID</th>
                  <th className="py-1">Barcode</th>
                  <th className="py-1">Price</th>
                  <th className="py-1">Stock</th>
                  <th className="py-1">Image</th>
                  <th className="py-1">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {group.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2">
                      <Checkbox
                        checked={picked.includes(item.id)}
                        onCheckedChange={() => toggle(item.id)}
                        aria-label={`Select ${item.name} for deletion`}
                      />
                    </td>
                    <td className="py-2 pr-2">{item.name}</td>
                    <td className="py-2 pr-2">{item.product_code ?? "—"}</td>
                    <td className="py-2 pr-2">{item.barcode ?? "—"}</td>
                    <td className="py-2 pr-2">{formatPeso(item.price_cents)}</td>
                    <td className="py-2 pr-2">{item.stock_qty ?? "not tracked"}</td>
                    <td className="py-2 pr-2">{item.has_image ? "Yes" : "No"}</td>
                    <td className="py-2 pr-2">{formatDate(item.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {picked.length > 0 && (
        <div className="sticky bottom-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card/95 p-3 backdrop-blur">
          <span className="text-sm">{picked.length} copy/copies marked for deletion</span>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setPicked([])}>
              Clear
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={busy}
              onClick={() => onDelete(picked, pickedNames)}
            >
              Delete marked copies
            </Button>
          </div>
        </div>
      )}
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
