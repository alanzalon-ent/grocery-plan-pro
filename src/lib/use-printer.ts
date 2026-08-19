import * as React from "react";
import { toast } from "sonner";
import {
  CONNECTION_LABELS,
  DEFAULT_SETTINGS,
  loadPrinterSettings,
  recordPrint,
  savePrinterSettings,
  sendToPrinter,
  wasAutoPrinted,
  type PrinterSettings,
} from "@/lib/printer";
import { buildOrderReceipt, type ReceiptItem, type ReceiptOrder } from "@/lib/receipt";
import { getOrderDetail } from "@/lib/admin.functions";

/** Device-scoped printer settings, kept in sync across mounted components. */
export function usePrinterSettings() {
  const [settings, setSettings] = React.useState<PrinterSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    const sync = () => setSettings(loadPrinterSettings());
    sync();
    setReady(true);
    window.addEventListener("dsm:printer-settings", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("dsm:printer-settings", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const update = React.useCallback((next: PrinterSettings) => {
    setSettings(next);
    savePrinterSettings(next);
  }, []);

  return { settings, update, ready };
}

export async function printOrderById(
  orderId: string,
  settings: PrinterSettings,
  opts: { logKey: string },
) {
  const detail = await getOrderDetail({ data: { id: orderId } });
  if (!detail?.order) return { ok: false as const, error: "Order could not be loaded for printing." };
  const receipt = buildOrderReceipt(
    detail.order as unknown as ReceiptOrder,
    (detail.items ?? []) as unknown as ReceiptItem[],
    settings,
  );
  const result = await sendToPrinter(settings, receipt, detail.order.order_number);
  if (result.ok) recordPrint(opts.logKey);
  return result;
}

/**
 * Auto-print new PENDING orders exactly once per device.
 * Reads the orders the admin screens already load — no second order system,
 * and a print failure never touches order state.
 */
export function useAutoPrint(orders: Array<{ id: string; status: string }> | undefined) {
  const { settings } = usePrinterSettings();
  const busy = React.useRef(false);

  React.useEffect(() => {
    if (!orders || !settings.enabled || !settings.autoPrint) return;
    if (busy.current) return;

    const queue = orders.filter((o) => o.status === "pending" && !wasAutoPrinted(o.id));
    if (queue.length === 0) return;

    busy.current = true;
    void (async () => {
      for (const order of queue) {
        const result = await printOrderById(order.id, settings, { logKey: `auto:${order.id}` });
        if (result.ok) {
          toast.success("Order receipt sent to the printer");
        } else {
          toast.error("Order received, but printing failed.", {
            description: result.error,
            action: {
              label: "Retry print",
              onClick: () => {
                void printOrderById(order.id, settings, { logKey: `auto:${order.id}` }).then((r) => {
                  if (r.ok) toast.success("Receipt sent to the printer");
                  else toast.error(r.error);
                });
              },
            },
          });
          break; // stop the batch; the order itself is untouched and safe
        }
      }
      busy.current = false;
    })();
  }, [orders, settings]);
}

export { CONNECTION_LABELS };
