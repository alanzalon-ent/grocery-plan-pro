import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { importProducts, listCatalog, listOrders } from "@/lib/admin.functions";
import { formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/admin/data")({
  component: AdminData,
});

const PRODUCT_HEADERS = ["name", "category", "price", "sakada_price", "image_url", "active"];
const BACKUP_HEADERS = ["id", ...PRODUCT_HEADERS];


function toCsv(headers: string[], rows: (string | number)[][]) {
  const escape = (value: string | number) => {
    const text = String(value ?? "");
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [headers.join(","), ...rows.map((row) => row.map(escape).join(","))];
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

function download(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < src.length; i += 1) {
    const char = src[i];
    if (quoted) {
      if (char === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += char;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") field += char;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

function AdminData() {
  const queryClient = useQueryClient();
  const catalog = useQuery({ queryKey: ["admin-catalog"], queryFn: () => listCatalog() });
  const orders = useQuery({ queryKey: ["admin-orders"], queryFn: () => listOrders() });
  const [result, setResult] = React.useState<{
    imported: number;
    updated: number;
    failed: Array<{ row: number; message: string }>;
  } | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const runImport = useMutation({
    mutationFn: (rows: any[]) => importProducts({ data: { rows } }),
    onSuccess: (data) => {
      setResult(data);
      toast.success(`${data.imported} added, ${data.updated} updated`);
      void queryClient.invalidateQueries({ queryKey: ["admin-catalog"] });
      void queryClient.invalidateQueries({ queryKey: ["storefront"] });
    },
    onError: () => toast.error("Import failed. Check the file format."),
  });

  const productRow = (p: any) => [
    p.name,
    (catalog.data?.categories ?? []).find((c: any) => c.id === p.category_id)?.name ?? "",
    (p.price_cents / 100).toFixed(2),
    p.sakada_price_cents == null ? "" : (p.sakada_price_cents / 100).toFixed(2),
    p.image_url ?? "",
    p.is_active ? "TRUE" : "FALSE",
  ];

  const exportProducts = () => {
    const rows = (catalog.data?.products ?? []).map(productRow);
    download(`desilva-products-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(PRODUCT_HEADERS, rows));
  };

  const exportBackup = () => {
    const rows = (catalog.data?.products ?? []).map((p: any) => [p.id, ...productRow(p)]);
    download(`desilva-products-backup-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(BACKUP_HEADERS, rows));
  };


  const exportOrders = () => {
    const rows = (orders.data?.orders ?? []).map((o: any) => [
      o.order_number,
      o.customer_name,
      o.mobile,
      o.status,
      (o.total_cents / 100).toFixed(2),
      formatDateTime(o.created_at),
    ]);
    download(
      `desilva-orders-${new Date().toISOString().slice(0, 10)}.csv`,
      toCsv(["order_number", "customer_name", "mobile", "status", "total", "placed_at"], rows),
    );
  };

  const handleFile = async (file: File) => {
    const text = await file.text();
    const table = parseCsv(text);
    if (table.length < 2) {
      toast.error("That file has no data rows.");
      return;
    }
    const header = table[0]!.map((h) => h.trim().toLowerCase());
    const index = (key: string) => header.indexOf(key);
    const required = ["name", "price"];
    const missing = required.filter((key) => index(key) === -1);
    if (missing.length) {
      toast.error(`Missing column(s): ${missing.join(", ")}`);
      return;
    }
    const get = (row: string[], key: string) => (index(key) === -1 ? "" : (row[index(key)] ?? "").trim());

    const rows = table.slice(1).map((row, i) => {
      const id = get(row, "id");
      const sakada = get(row, "sakada_price");
      return {
        row: i + 2,
        ...(id ? { id } : {}),
        name: get(row, "name"),
        category: get(row, "category"),
        price: Number(get(row, "price") || 0),
        sakada_price: sakada === "" ? null : Number(sakada),
        image_url: get(row, "image_url"),
        active: !["false", "0", "no"].includes(get(row, "active").toLowerCase()),
      };
    });


    runImport.mutate(rows);
  };

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-700 text-primary">Import & export</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Spreadsheet files are UTF-8 with BOM so they open cleanly in Excel, and can be used to sync
        with your POS by hand.
      </p>

      <section className="mt-6 rounded-2xl border border-border bg-card p-5">
        <h2 className="text-lg">Export</h2>
        <div className="mt-3 flex flex-wrap gap-3">
          <Button variant="outline" onClick={exportProducts}>
            Download products CSV
          </Button>
          <Button variant="outline" onClick={exportOrders}>
            Download orders CSV
          </Button>
          <Button variant="outline" onClick={exportBackup}>
            Internal backup (with Product ID)
          </Button>
          <Button
            variant="ghost"
            onClick={() => download("desilva-product-template.csv", toCsv(PRODUCT_HEADERS, []))}
          >
            Blank import template
          </Button>
        </div>
      </section>

      <section className="mt-5 rounded-2xl border border-border bg-card p-5">
        <h2 className="text-lg">Import products</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Rows are matched on Product ID when present, otherwise on product name. Required columns:
          name, price. Optional: category, sakada_price, image_url, active.
        </p>

        <div className="mt-4">
          <Label htmlFor="csv-file" className="sr-only">
            CSV file
          </Label>
          <input
            id="csv-file"
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-primary file:px-4 file:py-2 file:text-primary-foreground"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
              if (fileRef.current) fileRef.current.value = "";
            }}
          />
        </div>
        {runImport.isPending && <p className="mt-3 text-sm text-muted-foreground">Importing…</p>}
        {result && (
          <div className="mt-4 rounded-xl bg-accent/50 p-4 text-sm">
            <p>
              {result.imported} product(s) added, {result.updated} updated, {result.failed.length}{" "}
              skipped.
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
          </div>
        )}
      </section>
    </div>
  );
}
