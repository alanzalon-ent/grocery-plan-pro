/**
 * Thermal receipt text generator.
 * Uses only the price snapshots stored on the order — nothing is recalculated,
 * and no SKU, barcode, stock, cost price or database id is ever printed.
 */
import { STORE_NAME } from "@/lib/brand";
import { formatOrderNo } from "@/lib/format";
import type { PrinterSettings } from "@/lib/printer";

export type ReceiptItem = {
  product_name: string;
  quantity: number;
  unit?: string | null;
  unit_price_cents: number;
  line_total_cents: number;
};

export type ReceiptOrder = {
  order_number: string;
  display_no?: number | null;
  customer_name: string;
  store_name_snapshot?: string | null;
  pricing_mode?: string | null;
  fulfillment_method?: string | null;
  status: string;
  total_cents: number;
  created_at: string;
};

function width(paper: "58" | "80") {
  return paper === "80" ? 42 : 32;
}

function line(char: string, w: number) {
  return char.repeat(w);
}

function center(text: string, w: number) {
  const trimmed = text.slice(0, w);
  const pad = Math.max(0, Math.floor((w - trimmed.length) / 2));
  return " ".repeat(pad) + trimmed;
}

function peso(cents: number) {
  return `P${((cents ?? 0) / 100).toFixed(2)}`;
}

function twoCols(left: string, right: string, w: number) {
  const space = Math.max(1, w - right.length - left.length);
  if (left.length + right.length + 1 > w) {
    return `${left.slice(0, w)}\n${" ".repeat(Math.max(0, w - right.length))}${right}`;
  }
  return left + " ".repeat(space) + right;
}

function dateParts(iso: string) {
  const d = new Date(iso);
  try {
    return {
      date: d.toLocaleDateString("en-PH", { day: "2-digit", month: "short", year: "numeric" }),
      time: d.toLocaleTimeString("en-PH", { hour: "2-digit", minute: "2-digit" }),
    };
  } catch {
    return { date: iso, time: "" };
  }
}

export function buildOrderReceipt(
  order: ReceiptOrder,
  items: ReceiptItem[],
  settings: PrinterSettings,
): string {
  const w = width(settings.paper);
  const f = settings.fields;
  const out: string[] = [];

  out.push(line("=", w));
  out.push(center(STORE_NAME.toUpperCase(), w));
  out.push(line("=", w));
  out.push("");

  if (f.orderNumber) {
    out.push("ORDER:");
    out.push(formatOrderNo(order.display_no, order.order_number));
    out.push("");
  }
  if (f.storeName && order.store_name_snapshot) {
    out.push("STORE:");
    out.push(order.store_name_snapshot);
    out.push("");
  }
  if (f.customerName) {
    out.push("CUSTOMER:");
    out.push(order.customer_name);
    out.push("");
  }
  if (f.pricingType) {
    out.push("TYPE:");
    out.push(isSakada(order) ? "SAKADA ORDER" : "REGULAR ORDER");
    out.push("");
  }
  if (f.dateTime) {
    const { date, time } = dateParts(order.created_at);
    out.push("DATE:");
    out.push(date);
    out.push("TIME:");
    out.push(time);
    out.push("");
  }

  if (f.items) {
    out.push(line("-", w));
    out.push(twoCols("ITEM", f.lineTotal ? "QTY   TOTAL" : "QTY", w));
    out.push(line("-", w));
    out.push("");
    for (const item of items) {
      const qty = f.quantity ? String(item.quantity) : "";
      const total = f.lineTotal ? peso(item.line_total_cents) : "";
      const right = [qty, total].filter(Boolean).join("  ");
      out.push(twoCols(item.product_name.slice(0, w - right.length - 1), right, w));
      if (f.unitPrice) {
        out.push(`  @ ${peso(item.unit_price_cents)}${item.unit ? ` / ${item.unit}` : ""}`);
      }
    }
    out.push("");
  }

  if (f.grandTotal) {
    out.push(line("-", w));
    out.push(twoCols("TOTAL", peso(order.total_cents), w));
    out.push(line("-", w));
    out.push("");
  }

  if (f.pickupInfo) {
    out.push("PICKUP:");
    out.push((order.fulfillment_method ?? "pickup").toLowerCase() === "pickup" ? "STORE PICKUP" : String(order.fulfillment_method).toUpperCase());
    out.push("");
  }

  out.push("STATUS:");
  out.push(order.status.toUpperCase());
  out.push("");
  out.push(line("=", w));
  out.push(center(order.status === "pending" ? "ORDER RECEIVED" : "THANK YOU", w));
  out.push(line("=", w));

  return out.join("\n");
}

export function isSakada(order: { pricing_mode?: string | null }) {
  return (order.pricing_mode ?? "regular").toLowerCase() === "sakada";
}

export function buildTestReceipt(settings: PrinterSettings, connectionLabel: string): string {
  const w = width(settings.paper);
  const { date, time } = dateParts(new Date().toISOString());
  return [
    line("-", w),
    center(STORE_NAME.toUpperCase(), w),
    "",
    center("PRINTER TEST", w),
    line("-", w),
    "",
    "Printer:",
    settings.printerName || "(not set)",
    "",
    "Model:",
    settings.printerModel || "(not set)",
    "",
    "Connection:",
    connectionLabel,
    "",
    "Date:",
    `${date} ${time}`,
    "",
    line("-", w),
    center("TEST PRINT SENT", w),
    line("-", w),
  ].join("\n");
}
