/**
 * Printer layer — deliberately separate from the ordering system.
 * Nothing here can create, modify or cancel an order; a print failure is
 * always local to the device and never touches order state.
 *
 * Settings + print log live in device localStorage (no schema change).
 */
import {
  getBluetoothPrinterState,
  isWebBluetoothAvailable,
  reconnectBluetoothPrinter,
  writeToBluetoothPrinter,
} from "@/lib/bluetooth-printer";
import { encodeEscPosReceipt } from "@/lib/escpos";

export type ConnectionType = "system" | "usb" | "bluetooth" | "lan";

export type ReceiptFields = {
  orderNumber: boolean;
  storeName: boolean;
  customerName: boolean;
  pricingType: boolean;
  items: boolean;
  quantity: boolean;
  unitPrice: boolean;
  lineTotal: boolean;
  grandTotal: boolean;
  dateTime: boolean;
  pickupInfo: boolean;
};

export type PrinterSettings = {
  enabled: boolean;
  autoPrint: boolean;
  printerName: string;
  printerModel: string;
  connection: ConnectionType;
  paper: "58" | "80";
  /** Remembered Web Bluetooth printer (for silent reconnect). */
  bluetoothDeviceId: string;
  bluetoothDeviceName: string;
  fields: ReceiptFields;
};

export const DEFAULT_SETTINGS: PrinterSettings = {
  enabled: false,
  autoPrint: false, // required default: OFF
  printerName: "",
  printerModel: "",
  connection: "system",
  paper: "58",
  bluetoothDeviceId: "",
  bluetoothDeviceName: "",
  fields: {
    orderNumber: true,
    storeName: true,
    customerName: true,
    pricingType: true,
    items: true,
    quantity: true,
    unitPrice: false,
    lineTotal: true,
    grandTotal: true,
    dateTime: true,
    pickupInfo: true,
  },
};

const SETTINGS_KEY = "dsm.printer.settings";
const LOG_KEY = "dsm.printer.log";

export function loadPrinterSettings(): PrinterSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PrinterSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      fields: { ...DEFAULT_SETTINGS.fields, ...(parsed.fields ?? {}) },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function savePrinterSettings(settings: PrinterSettings) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    window.dispatchEvent(new CustomEvent("dsm:printer-settings"));
  } catch {
    /* storage unavailable — settings stay in memory for this session */
  }
}

/* ---------------------------------------------------------------- capability */

export type Capability = {
  supported: boolean;
  label: string;
  detail: string;
};

export const CONNECTION_LABELS: Record<ConnectionType, string> = {
  system: "System / OS print dialog",
  usb: "USB (direct from browser)",
  bluetooth: "Bluetooth (direct from browser)",
  lan: "Wi-Fi / LAN (direct from browser)",
};

/** Honest capability detection — never claims an unsupported transport works. */
export function detectCapability(connection: ConnectionType): Capability {
  if (typeof window === "undefined") {
    return { supported: false, label: "Unknown", detail: "Checking this device…" };
  }
  switch (connection) {
    case "system":
      return typeof window.print === "function"
        ? {
            supported: true,
            label: "Supported on this device",
            detail:
              "Receipts are sent to the device print dialog, which can reach any printer already installed on the phone, tablet or computer (including AirPrint / Mopria thermal printers).",
          }
        : { supported: false, label: "Not available", detail: "This browser cannot open a print dialog." };
    case "usb": {
      const hasWebUsb = "usb" in navigator;
      return {
        supported: false,
        label: hasWebUsb ? "Detected, not implemented yet" : "Not supported by this browser",
        detail: hasWebUsb
          ? "This browser exposes WebUSB, but raw thermal printing needs the exact printer model and command set (ESC/POS or other). Coming soon."
          : "Mobile browsers (iOS Safari, most Android browsers) cannot talk to a USB printer. A local print bridge app is required.",
      };
    }
    case "bluetooth": {
      const hasWebBt = isWebBluetoothAvailable();
      return {
        supported: hasWebBt,
        label: hasWebBt ? "Supported on this device" : "Not supported by this browser",
        detail: hasWebBt
          ? "Direct ESC/POS printing to a Bluetooth thermal printer. Tap Connect printer below and pick the printer once; after that, receipts print with no dialog. Keep this tab open for auto-print."
          : "This browser cannot pair directly with a Bluetooth printer. Use Chrome on an Android phone or tablet (iPhone/iPad browsers do not support Web Bluetooth), or use the system print dialog.",
      };
    }
    case "lan":
      return {
        supported: false,
        label: "Not possible from a browser",
        detail:
          "Browsers cannot open a raw TCP socket to port 9100. LAN printing needs a small local print service (bridge) on the same network. Coming soon.",
      };
  }
}

export type PrinterStatus = "connected" | "disconnected" | "not_configured" | "disabled";

export function printerStatus(settings: PrinterSettings): PrinterStatus {
  if (!settings.enabled) return "disabled";
  if (settings.connection === "bluetooth") {
    if (!settings.bluetoothDeviceId && !settings.printerName.trim()) return "not_configured";
    return getBluetoothPrinterState().connected ? "connected" : "disconnected";
  }
  if (!settings.printerName.trim()) return "not_configured";
  return detectCapability(settings.connection).supported ? "connected" : "disconnected";
}

export const STATUS_TEXT: Record<PrinterStatus, string> = {
  connected: "Connected",
  disconnected: "Disconnected",
  not_configured: "Not configured",
  disabled: "Printer disabled",
};

/* ------------------------------------------------------------------ print log */

export type PrintLogEntry = { at: string; count: number };

export function loadPrintLog(): Record<string, PrintLogEntry> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(window.localStorage.getItem(LOG_KEY) ?? "{}") as Record<string, PrintLogEntry>;
  } catch {
    return {};
  }
}

/** Unique event id per order+auto-print, so refresh/reconnect never reprints. */
export function wasAutoPrinted(orderId: string): boolean {
  return Boolean(loadPrintLog()[`auto:${orderId}`]);
}

export function recordPrint(key: string) {
  if (typeof window === "undefined") return;
  try {
    const log = loadPrintLog();
    const prev = log[key];
    log[key] = { at: new Date().toISOString(), count: (prev?.count ?? 0) + 1 };
    const keys = Object.keys(log);
    if (keys.length > 500) delete log[keys[0]!];
    window.localStorage.setItem(LOG_KEY, JSON.stringify(log));
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------- printing */

export type PrintResult = { ok: true } | { ok: false; error: string };

/**
 * Sends receipt text to the configured printer transport.
 * System dialog and direct Bluetooth (ESC/POS) are implemented; USB/LAN
 * return a clear failure instead of a fake success.
 * Bluetooth never opens the device picker here — pairing needs a user tap
 * in Admin -> Printer, so auto-print only reuses/reconnects silently.
 */
export async function sendToPrinter(
  settings: PrinterSettings,
  receipt: string,
  title: string,
): Promise<PrintResult> {
  if (!settings.enabled) return { ok: false, error: "The printer is turned off in Printer settings." };
  if (
    !settings.printerName.trim() &&
    !(settings.connection === "bluetooth" && settings.bluetoothDeviceId)
  ) {
    return { ok: false, error: "No printer has been configured yet." };
  }

  const capability = detectCapability(settings.connection);
  if (!capability.supported) {
    return {
      ok: false,
      error: `${CONNECTION_LABELS[settings.connection]} cannot be used from this device yet. ${capability.detail}`,
    };
  }

  if (settings.connection === "bluetooth") {
    const reconnected = await reconnectBluetoothPrinter(settings.bluetoothDeviceId);
    if (!reconnected.ok) return reconnected;
    return writeToBluetoothPrinter(encodeEscPosReceipt(receipt, settings.paper));
  }

  return printViaSystemDialog(receipt, title, settings.paper);
}

export function printViaSystemDialog(
  receipt: string,
  title: string,
  paper: "58" | "80",
): Promise<PrintResult> {
  return new Promise((resolve) => {
    if (typeof document === "undefined") {
      resolve({ ok: false, error: "Printing is only available in the browser." });
      return;
    }
    try {
      const width = paper === "80" ? "72mm" : "48mm";
      const frame = document.createElement("iframe");
      frame.setAttribute("aria-hidden", "true");
      frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
      document.body.appendChild(frame);

      const doc = frame.contentDocument;
      const win = frame.contentWindow;
      if (!doc || !win) {
        frame.remove();
        resolve({ ok: false, error: "The browser blocked the print window." });
        return;
      }

      doc.open();
      doc.write(
        `<!doctype html><html><head><title>${escapeHtml(title)}</title><style>
          @page { size: ${width} auto; margin: 3mm; }
          body { margin:0; font-family: "Courier New", ui-monospace, monospace; font-size: 11px; line-height: 1.35; }
          pre { margin:0; white-space: pre-wrap; width: ${width}; }
        </style></head><body><pre>${escapeHtml(receipt)}</pre></body></html>`,
      );
      doc.close();

      win.focus();
      win.print();
      window.setTimeout(() => frame.remove(), 2000);
      resolve({ ok: true });
    } catch (error) {
      console.error("print failed", error);
      resolve({ ok: false, error: "The print job could not be sent from this device." });
    }
  });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>]/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : "&gt;"));
}
