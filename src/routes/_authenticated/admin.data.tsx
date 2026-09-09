import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import {
  getDataQuality,
  importProducts,
  listCatalog,
  listDuplicateProducts,
} from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { AdminOnly } from "./admin";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/admin/data")({
  component: () => (
    <AdminOnly>
      <AdminData />
    </AdminOnly>
  ),
  head: () => ({
    meta: [
      { title: "Excel Import & Export | De Silva Mini Mart" },
      {
        name: "description",
        content:
          "Export the De Silva Mini Mart product list to Excel and import updated .xlsx files with validation and preview.",
      },
    ],
  }),
});

const HEADERS = [
  "Product ID",
  "Product Name",
  "Price",
  "SAKADA Price",
  "Barcode",
  "Category",
  "Stock",
  "Unit",
  "Image URL",
  "Description",
] as const;

const REQUIRED = ["Product ID", "Product Name", "Price"] as const;

type ParsedRow = {
  row: number;
  product_code: string;
  name: string;
  price: number;
  sakada_price: number | null;
  barcode: string;
  category: string;
  stock: number | null;
  unit: string;
  image_url: string;
  description: string;
};

type Preview = {
  fileName: string;
  valid: ParsedRow[];
  errors: Array<{ row: number; message: string }>;
  newCount: number;
  existingCount: number;
};

/**
 * The Excel library is only needed when an admin actually exports or imports,
 * so it is loaded on demand instead of shipping in the page bundle.
 */
async function xlsx() {
  return await import("xlsx");
}

async function writeSheet(rows: Record<string, unknown>[], filename: string) {
  const XLSX = await xlsx();
  const sheet = XLSX.utils.json_to_sheet(rows, { header: [...HEADERS] });
  sheet["!cols"] = HEADERS.map((h) => ({ wch: Math.max(12, h.length + 4) }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Products");
  XLSX.writeFile(book, filename);
}


function num(value: unknown): number | null {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const parsed = Number(String(value).replace(/[₱,\s]/g, ""));
  return Number.isFinite(parsed) ? parsed : NaN;
}

function text(value: unknown): string {
  return value === null || value === undefined ? "" : String(value).trim();
}

function AdminData() {
  const queryClient = useQueryClient();
  const catalog = useQuery({ queryKey: ["admin-catalog"], queryFn: () => listCatalog() });
  const quality = useQuery({ queryKey: ["admin-data-quality"], queryFn: () => getDataQuality() });
  const [showDuplicates, setShowDuplicates] = React.useState(false);
  const duplicates = useQuery({
    queryKey: ["admin-duplicates"],
    queryFn: () => listDuplicateProducts(),
    enabled: showDuplicates,
  });
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [existingMode, setExistingMode] = React.useState<"update" | "skip">("update");
  const [result, setResult] = React.useState<{
    imported: number;
    updated: number;
    skipped: number;
    failed: Array<{ row: number; message: string }>;
  } | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const products = catalog.data?.products ?? [];
  const categories = catalog.data?.categories ?? [];
  const categoryName = (id: string | null) =>
    categories.find((c: any) => c.id === id)?.name ?? "";

  const runImport = useMutation({
    mutationFn: (rows: ParsedRow[]) =>
      importProducts({ data: { rows, existing: existingMode } }),
    onSuccess: (data) => {
      setResult(data);
      setPreview(null);
      toast.success(`${data.imported} added, ${data.updated} updated, ${data.skipped} skipped`);
      void queryClient.invalidateQueries({ queryKey: ["admin-catalog"] });
      void queryClient.invalidateQueries({ queryKey: ["storefront"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-data-quality"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-duplicates"] });
    },
    onError: () => toast.error("Import failed. Please try again."),
  });

  const exportProducts = () => {
    const rows = products.map((p: any) => ({
      "Product ID": p.product_code ?? "",
      "Product Name": p.name,
      Price: p.price_cents / 100,
      "SAKADA Price": p.sakada_price_cents == null ? "" : p.sakada_price_cents / 100,
      Barcode: p.barcode ?? "",
      Category: categoryName(p.category_id),
      Stock: p.stock_qty ?? "",
      Unit: p.unit ?? "",
      "Image URL": p.image_url ?? "",
      Description: p.description ?? "",
    }));
    writeSheet(rows, `desilva-products-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const downloadTemplate = () => {
    writeSheet(
      [
        {
          "Product ID": "P-1001",
          "Product Name": "Sample Rice 5kg",
          Price: 320,
          "SAKADA Price": 298,
          Barcode: "4800012345678",
          Category: "Rice & Grains",
          Stock: 25,
          Unit: "sack",
          "Image URL": "https://example.com/rice.jpg",
          Description: "Premium white rice, 5 kilos",
        },
        {
          "Product ID": "P-1002",
          "Product Name": "Sample Cooking Oil 1L",
          Price: 145,
          "SAKADA Price": "",
          Barcode: "",
          Category: "Pantry",
          Stock: 40,
          Unit: "bottle",
          "Image URL": "",
          Description: "",
        },
      ],
      "desilva-product-template.xlsx",
    );
  };

  const handleFile = async (file: File) => {
    setResult(null);
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      toast.error("Only Excel (.xlsx) files are supported.");
      return;
    }
    let table: any[][];
    try {
      const XLSX = await xlsx();
      const book = XLSX.read(await file.arrayBuffer(), { type: "array" });

      const sheetName = book.SheetNames[0];
      const sheet = sheetName ? book.Sheets[sheetName] : undefined;
      if (!sheet) {
        toast.error("That Excel file has no sheets.");
        return;
      }
      table = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, blankrows: false, raw: true });
    } catch {
      toast.error("Only Excel (.xlsx) files are supported.");
      return;
    }

    if (table.length < 2) {
      toast.error("That file has no data rows.");
      return;
    }

    const header = (table[0] ?? []).map((h) => text(h).toLowerCase());
    const missing = REQUIRED.filter((key) => !header.includes(key.toLowerCase()));
    if (missing.length) {
      toast.error(`Missing required column(s): ${missing.join(", ")}`);
      return;
    }
    const cell = (row: any[], key: string) => {
      const idx = header.indexOf(key.toLowerCase());
      return idx === -1 ? "" : row[idx];
    };

    const existingCodes = new Set(
      products
        .map((p: any) => (p.product_code ?? "").trim().toLowerCase())
        .filter((c: string) => c !== ""),
    );

    const valid: ParsedRow[] = [];
    const errors: Array<{ row: number; message: string }> = [];
    const seen = new Set<string>();
    let newCount = 0;
    let existingCount = 0;

    table.slice(1).forEach((raw, i) => {
      const rowNumber = i + 2;
      const code = text(cell(raw, "Product ID"));
      const name = text(cell(raw, "Product Name"));
      const price = num(cell(raw, "Price"));
      const sakada = num(cell(raw, "SAKADA Price"));
      const stock = num(cell(raw, "Stock"));
      const problems: string[] = [];

      if (!code) problems.push("Product ID is required");
      else if (seen.has(code.toLowerCase())) problems.push(`Duplicate Product ID "${code}" in file`);
      if (!name) problems.push("Product Name is required");
      if (price === null) problems.push("Price is required");
      else if (Number.isNaN(price) || price < 0) problems.push("Price must be a valid number");
      if (sakada !== null && (Number.isNaN(sakada) || sakada < 0))
        problems.push("SAKADA Price must be a valid number");
      if (stock !== null && (Number.isNaN(stock) || stock < 0))
        problems.push("Stock must be a valid number");

      if (problems.length) {
        errors.push({ row: rowNumber, message: problems.join("; ") });
        return;
      }

      seen.add(code.toLowerCase());
      if (existingCodes.has(code.toLowerCase())) existingCount += 1;
      else newCount += 1;

      valid.push({
        row: rowNumber,
        product_code: code,
        name,
        price: price as number,
        sakada_price: sakada,
        barcode: text(cell(raw, "Barcode")),
        category: text(cell(raw, "Category")),
        stock: stock === null ? null : Math.round(stock),
        unit: text(cell(raw, "Unit")),
        image_url: text(cell(raw, "Image URL")),
        description: text(cell(raw, "Description")),
      });
    });

    setPreview({ fileName: file.name, valid, errors, newCount, existingCount });
  };

  return (
    <div className="max-w-3xl pb-16">
      <h1 className="text-2xl font-700 text-primary">Excel import &amp; export</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Excel only. Export the product list, edit it in Excel, then import the same file back.
      </p>

      <section className="mt-6 rounded-2xl border border-border bg-card p-5">
        <h2 className="text-lg">Export</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {products.length} product(s) in the catalog.
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          <Button onClick={exportProducts} disabled={catalog.isLoading}>
            Export to Excel
          </Button>
          <Button variant="outline" onClick={downloadTemplate}>
            Download Excel template
          </Button>
        </div>
      </section>

      <section className="mt-5 rounded-2xl border border-border bg-card p-5">
        <h2 className="text-lg">Product data quality</h2>
        {quality.isLoading || !quality.data ? (
          <p className="mt-2 text-sm text-muted-foreground">Checking the product list…</p>
        ) : (
          <>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
              {[
                ["Products", quality.data.total_products],
                ["Active", quality.data.active_products],
                ["Zero price", quality.data.zero_price],
                ["No stock set", quality.data.missing_stock],
                ["Out of stock", quality.data.out_of_stock],
                ["No Product ID", quality.data.missing_code],
                ["Duplicate names", quality.data.duplicate_name_groups],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-xl bg-muted/50 p-3">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="font-display text-lg font-700">{value as number}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">
              Nothing is deleted automatically. Review duplicates and decide yourself.
            </p>
            <Button
              variant="outline"
              className="mt-3"
              onClick={() => setShowDuplicates((v) => !v)}
            >
              {showDuplicates ? "Hide duplicate report" : "Show duplicate report"}
            </Button>
            {showDuplicates && (
              <div className="mt-3 max-h-96 space-y-3 overflow-y-auto">
                {duplicates.isLoading && (
                  <p className="text-sm text-muted-foreground">Building the report…</p>
                )}
                {duplicates.data?.groups.length === 0 && (
                  <p className="text-sm text-muted-foreground">No duplicate product names found.</p>
                )}
                {(duplicates.data?.groups ?? []).map((group) => (
                  <div key={group.normalized_name} className="rounded-xl border border-border p-3">
                    <p className="text-sm font-medium">
                      {group.normalized_name} — {group.count} entries
                    </p>
                    <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                      {group.items.map((item) => (
                        <li key={item.id} className="break-words">
                          {item.name} · ID {item.product_code ?? "—"} ·{" "}
                          {(item.price_cents / 100).toFixed(2)} · stock{" "}
                          {item.stock_qty ?? "not tracked"}
                          {item.is_active ? "" : " · hidden"}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      <section className="mt-5 rounded-2xl border border-border bg-card p-5">
        <h2 className="text-lg">Import from Excel</h2>

        <div className="mt-3 rounded-xl bg-accent/40 p-4 text-sm">
          <p className="font-medium">Excel import instructions</p>
          <p className="mt-1 text-muted-foreground">
            Upload a <strong>.xlsx</strong> file. The first sheet is read and the first row must be
            the column headers.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <p className="font-medium">Required columns</p>
              <ul className="mt-1 list-disc pl-5 text-muted-foreground">
                <li>Product ID</li>
                <li>Product Name</li>
                <li>Price</li>
              </ul>
            </div>
            <div>
              <p className="font-medium">Optional columns</p>
              <ul className="mt-1 list-disc pl-5 text-muted-foreground">
                <li>SAKADA Price</li>
                <li>Barcode</li>
                <li>Category</li>
                <li>Stock</li>
                <li>Unit</li>
                <li>Image URL</li>
                <li>Description</li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Label htmlFor="xlsx-file" className="sr-only">
            Excel file
          </Label>
          <input
            id="xlsx-file"
            ref={fileRef}
            type="file"
            disabled={runImport.isPending}
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-primary file:px-4 file:py-2 file:text-primary-foreground"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
              if (fileRef.current) fileRef.current.value = "";
            }}
          />
        </div>

        <div className="mt-4">
          <Label>Rows with an existing Product ID</Label>
          <Select
            value={existingMode}
            onValueChange={(value) => setExistingMode(value as "update" | "skip")}
          >
            <SelectTrigger className="mt-1 max-w-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="update">Update the existing product</SelectItem>
              <SelectItem value="skip">Reject the row (keep existing product)</SelectItem>
            </SelectContent>
          </Select>
          <p className="mt-1 text-xs text-muted-foreground">
            Nothing is changed until you press Continue in the preview below.
          </p>
        </div>
      </section>

      {preview && (
        <section className="mt-5 rounded-2xl border border-primary/40 bg-card p-5">
          <h2 className="text-lg">Import preview</h2>
          <p className="mt-1 text-xs text-muted-foreground">{preview.fileName}</p>
          <div className="mt-3 flex flex-wrap gap-2 text-sm">
            <Badge variant="secondary">{preview.valid.length} valid products</Badge>
            <Badge variant={preview.errors.length ? "destructive" : "outline"}>
              {preview.errors.length} invalid products
            </Badge>
            <Badge variant="outline">{preview.newCount} new products</Badge>
            <Badge variant="outline">{preview.existingCount} existing products</Badge>
          </div>

          {preview.existingCount > 0 && (
            <p className="mt-3 text-sm text-muted-foreground">
              {existingMode === "update"
                ? `${preview.existingCount} row(s) match an existing Product ID and will be updated.`
                : `${preview.existingCount} row(s) match an existing Product ID and will be rejected.`}
            </p>
          )}

          {preview.errors.length > 0 && (
            <div className="mt-3 max-h-64 overflow-y-auto rounded-xl bg-destructive/10 p-4 text-sm">
              <p className="font-medium">Fix these rows in Excel, then upload again:</p>
              <ul className="mt-2 list-disc pl-5">
                {preview.errors.map((e) => (
                  <li key={e.row}>
                    Row {e.row}: {e.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-3">
            <Button
              disabled={runImport.isPending || preview.valid.length === 0}
              onClick={() => runImport.mutate(preview.valid)}
            >
              {runImport.isPending
                ? "Importing…"
                : `Continue and import ${preview.valid.length} row(s)`}
            </Button>
            <Button variant="ghost" onClick={() => setPreview(null)} disabled={runImport.isPending}>
              Cancel
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Invalid rows are never imported.
          </p>
        </section>
      )}

      {result && (
        <section className="mt-5 rounded-2xl border border-border bg-card p-5 text-sm">
          <p className="font-medium">Import finished</p>
          <p className="mt-1 text-muted-foreground">
            {result.imported} added, {result.updated} updated, {result.skipped} skipped,{" "}
            {result.failed.length} failed.
          </p>
          {result.failed.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-muted-foreground">
              {result.failed.slice(0, 10).map((f) => (
                <li key={f.row}>
                  Row {f.row}: {f.message}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
