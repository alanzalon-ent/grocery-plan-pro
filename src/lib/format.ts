export function formatPeso(cents: number, currency = "PHP"): string {
  const value = (cents ?? 0) / 100;
  try {
    return new Intl.NumberFormat("en-PH", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
    }).format(value);
  } catch {
    return `₱${value.toFixed(2)}`;
  }
}

/** Short, permanent, sequential customer-facing order number: #0001, #10000. */
export function formatOrderNo(displayNo?: number | null, fallback = ""): string {
  if (displayNo === null || displayNo === undefined || Number.isNaN(Number(displayNo))) return fallback;
  return `#${String(displayNo).padStart(4, "0")}`;
}

export function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-PH", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

export const STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  preparing: "Preparing",
  ready: "Ready for Pickup",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const UNITS = [
  "pc",
  "pack",
  "kg",
  "g",
  "l",
  "ml",
  "can",
  "bottle",
  "sack",
  "box",
  "bar",
  "tube",
  "tray",
] as const;
