import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Printer, Wifi, Usb, Bluetooth, MonitorSmartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ReceiptPreview } from "@/components/store/ReceiptPreview";
import { usePrinterSettings } from "@/lib/use-printer";
import {
  CONNECTION_LABELS,
  detectCapability,
  printerStatus,
  recordPrint,
  sendToPrinter,
  STATUS_TEXT,
  type ConnectionType,
  type PrinterSettings,
  type ReceiptFields,
} from "@/lib/printer";
import { buildOrderReceipt, buildTestReceipt } from "@/lib/receipt";
import {
  connectBluetoothPrinter,
  disconnectBluetoothPrinter,
  getBluetoothPrinterState,
  subscribeBluetoothPrinter,
} from "@/lib/bluetooth-printer";
import { AdminOnly } from "./admin";

export const Route = createFileRoute("/_authenticated/admin/printer")({
  head: () => ({
    meta: [
      { title: "Printer Settings | De Silva Mini Mart" },
      { name: "description", content: "Configure receipt printing for De Silva Mini Mart orders." },
      { property: "og:title", content: "Printer Settings | De Silva Mini Mart" },
      { property: "og:description", content: "Internal printer configuration." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <AdminOnly>
      <PrinterSettingsPage />
    </AdminOnly>
  ),
});

const CONNECTION_ICONS: Record<ConnectionType, React.ElementType> = {
  system: MonitorSmartphone,
  usb: Usb,
  bluetooth: Bluetooth,
  lan: Wifi,
};

const FIELD_LABELS: Array<[keyof ReceiptFields, string]> = [
  ["orderNumber", "Print order number"],
  ["storeName", "Print store name"],
  ["customerName", "Print customer name"],
  ["pricingType", "Print SAKADA / REGULAR status"],
  ["items", "Print items"],
  ["quantity", "Print quantity"],
  ["unitPrice", "Print unit price"],
  ["lineTotal", "Print line total"],
  ["grandTotal", "Print grand total"],
  ["dateTime", "Print date / time"],
  ["pickupInfo", "Print pickup information"],
];

const SAMPLE_ORDER = {
  order_number: "DSM-20260819-0001",
  display_no: 1,
  customer_name: "Juan Dela Cruz",
  store_name_snapshot: "Juan's Sari-Sari Store",
  pricing_mode: "sakada",
  fulfillment_method: "pickup",
  status: "pending",
  total_cents: 63000,
  created_at: new Date().toISOString(),
};
const SAMPLE_ITEMS = [
  { product_name: "Coca Cola", quantity: 10, unit: "bottle", unit_price_cents: 4500, line_total_cents: 45000 },
  { product_name: "Lucky Me", quantity: 5, unit: "pack", unit_price_cents: 2000, line_total_cents: 10000 },
  { product_name: "Bread", quantity: 2, unit: "pack", unit_price_cents: 4000, line_total_cents: 8000 },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h2 className="text-xs font-700 tracking-wide text-muted-foreground uppercase">{title}</h2>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

function PrinterSettingsPage() {
  const { settings, update, ready } = usePrinterSettings();
  const [draft, setDraft] = React.useState<PrinterSettings | null>(null);
  const [showPreview, setShowPreview] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [connecting, setConnecting] = React.useState(false);
  const [btState, setBtState] = React.useState(getBluetoothPrinterState);

  React.useEffect(() => subscribeBluetoothPrinter(setBtState), []);

  React.useEffect(() => {
    if (ready) setDraft(settings);
    // only hydrate once the device settings are loaded
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!draft) return <p className="text-sm text-muted-foreground">Loading printer settings…</p>;

  const capability = detectCapability(draft.connection);
  const status = printerStatus(draft);
  const Icon = CONNECTION_ICONS[draft.connection];
  const set = (patch: Partial<PrinterSettings>) => setDraft({ ...draft, ...patch });
  const setField = (key: keyof ReceiptFields, value: boolean) =>
    setDraft({ ...draft, fields: { ...draft.fields, [key]: value } });

  const statusTone =
    status === "connected"
      ? "bg-primary/15 text-primary"
      : status === "disconnected"
        ? "bg-destructive/15 text-destructive"
        : "bg-secondary text-muted-foreground";

  const testPrint = async () => {
    setTesting(true);
    const receipt = buildTestReceipt(draft, CONNECTION_LABELS[draft.connection]);
    const result = await sendToPrinter(draft, receipt, "Printer test");
    setTesting(false);
    if (result.ok) {
      recordPrint("test");
      toast.success(
        draft.connection === "bluetooth"
          ? "Test receipt sent to the Bluetooth printer"
          : "Test receipt sent to the print dialog",
        {
          description: "Confirm on the printer that the test receipt actually came out.",
        },
      );
    } else {
      toast.error("Test print failed", { description: result.error });
    }
  };

  const connectPrinter = async () => {
    setConnecting(true);
    const result = await connectBluetoothPrinter();
    setConnecting(false);
    if (!result.ok) {
      toast.error("Could not connect to the printer", { description: result.error });
      return;
    }
    // Remember the device right away so auto-print can reconnect silently.
    const next: PrinterSettings = {
      ...draft,
      enabled: true,
      connection: "bluetooth",
      printerName: draft.printerName.trim() || result.deviceName,
      bluetoothDeviceId: result.deviceId,
      bluetoothDeviceName: result.deviceName,
    };
    setDraft(next);
    update(next);
    toast.success(`Connected to ${result.deviceName}`, {
      description: "Printer saved on this device. Try Test print below.",
    });
  };

  const disconnectPrinter = () => {
    disconnectBluetoothPrinter();
    toast.info("Printer disconnected", {
      description: "It stays saved here; reconnect anytime with Connect printer.",
    });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-10">
      <div className="flex items-center gap-2">
        <Printer className="size-5 text-primary" />
        <h1 className="font-display text-xl font-700 text-primary">Printer</h1>
      </div>

      <Section title="Printer status">
        <div className="flex flex-wrap items-center gap-2">
          <Badge className={statusTone}>{STATUS_TEXT[status]}</Badge>
          <Badge variant="outline" className="gap-1">
            <Icon className="size-3.5" /> {CONNECTION_LABELS[draft.connection]}
          </Badge>
        </div>
        <p className="text-sm">
          <span className="text-muted-foreground">Printer name: </span>
          {draft.printerName || "Not set"}
        </p>
        <p className="text-sm">
          <span className="text-muted-foreground">Printer model: </span>
          {draft.printerModel || "Not set"}
        </p>
        {draft.connection === "bluetooth" && (
          <p className="text-sm">
            <span className="text-muted-foreground">Bluetooth device: </span>
            {btState.connected
              ? `${btState.deviceName || draft.bluetoothDeviceName} (connected)`
              : draft.bluetoothDeviceName
                ? `${draft.bluetoothDeviceName} (saved, not connected)`
                : "None paired yet"}
          </p>
        )}
        <p className="rounded-xl bg-muted p-3 text-xs text-muted-foreground">
          <strong className="text-foreground">This device: </strong>
          {capability.label}. {capability.detail}
        </p>
      </Section>

      <Section title="Printer configuration">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="printer-enabled">Enable printer</Label>
          <Switch
            id="printer-enabled"
            checked={draft.enabled}
            onCheckedChange={(v) => set({ enabled: v })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="printer-name">Printer name</Label>
          <Input
            id="printer-name"
            value={draft.printerName}
            placeholder="Counter printer"
            onChange={(e) => set({ printerName: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="printer-model">Printer model</Label>
          <Input
            id="printer-model"
            value={draft.printerModel}
            placeholder="e.g. XPrinter XP-58IIH"
            onChange={(e) => set({ printerModel: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Connection type</Label>
          <Select
            value={draft.connection}
            onValueChange={(v) => set({ connection: v as ConnectionType })}
          >
            <SelectTrigger aria-label="Connection type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="system">{CONNECTION_LABELS.system}</SelectItem>
              <SelectItem value="usb">{CONNECTION_LABELS.usb} — coming soon</SelectItem>
              <SelectItem value="bluetooth">{CONNECTION_LABELS.bluetooth}</SelectItem>
              <SelectItem value="lan">{CONNECTION_LABELS.lan} — coming soon</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Paper size</Label>
          <Select value={draft.paper} onValueChange={(v) => set({ paper: v as "58" | "80" })}>
            <SelectTrigger aria-label="Paper size">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="58">58 mm</SelectItem>
              <SelectItem value="80">80 mm</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {draft.connection === "bluetooth" ? (
          <div className="space-y-2">
            {btState.connected ? (
              <Button
                variant="outline"
                className="w-full rounded-full"
                onClick={disconnectPrinter}
              >
                Disconnect printer
              </Button>
            ) : (
              <Button
                className="w-full rounded-full"
                onClick={connectPrinter}
                disabled={connecting || !capability.supported}
              >
                {connecting ? "Connecting…" : "Connect printer"}
              </Button>
            )}
            <p className="text-xs text-muted-foreground">
              Turn the printer on, keep it close, and pick it from the list. Works in Chrome on
              Android phones/tablets. Set the paper size above to match your printer (58 or 80
              mm), then Save settings.
            </p>
          </div>
        ) : (
          <Button
            variant="outline"
            className="w-full rounded-full"
            onClick={() =>
              toast.info("Direct printer pairing is coming soon", {
                description:
                  "USB and LAN pairing need the exact printer brand, model and command set. Bluetooth and the system print dialog work now.",
              })
            }
          >
            Connect printer — coming soon
          </Button>
        )}
      </Section>

      <Section title="Auto print">
        <div className="flex items-center justify-between gap-3">
          <div>
            <Label htmlFor="auto-print">Auto print new orders</Label>
            <p className="text-xs text-muted-foreground">
              Each new pending order prints once on this device. Reprints stay manual.
            </p>
          </div>
          <Switch
            id="auto-print"
            checked={draft.autoPrint}
            disabled={!draft.enabled}
            onCheckedChange={(v) => set({ autoPrint: v })}
          />
        </div>
      </Section>

      <Section title="Receipt format">
        {FIELD_LABELS.map(([key, label]) => (
          <div key={key} className="flex items-center justify-between gap-3">
            <Label htmlFor={`field-${key}`} className="font-normal">
              {label}
            </Label>
            <Switch
              id={`field-${key}`}
              checked={draft.fields[key]}
              onCheckedChange={(v) => setField(key, v)}
            />
          </div>
        ))}
      </Section>

      <Section title="Test print & preview">
        <div className="flex flex-wrap gap-2">
          <Button className="rounded-full" onClick={testPrint} disabled={testing}>
            Test print
          </Button>
          <Button
            variant="outline"
            className="rounded-full"
            onClick={() => setShowPreview((v) => !v)}
          >
            {showPreview ? "Hide preview" : "Print preview"}
          </Button>
        </div>
        {showPreview && (
          <ReceiptPreview
            text={buildOrderReceipt(SAMPLE_ORDER, SAMPLE_ITEMS, draft)}
            paper={draft.paper}
          />
        )}
      </Section>

      <div className="flex gap-2 pt-2">
        <Button
          className="w-full rounded-full"
          onClick={() => {
            update(draft);
            toast.success("Printer settings saved");
          }}
        >
          Save settings
        </Button>
      </div>
    </div>
  );
}
