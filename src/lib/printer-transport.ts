/**
 * Device transports for thermal printing (USB / Bluetooth / LAN bridge).
 *
 * Deliberately isolated from the ordering system: nothing here can create,
 * change or cancel an order. Every transport reports honestly — if the
 * platform cannot do it, we say so instead of faking a success.
 *
 * The module keeps a single live connection per browser tab and remembers the
 * chosen device so it can be silently re-attached after a reload.
 */

import { buildEscPosJob, chunkJob } from "@/lib/escpos";

/* ------------------------------------------------------------------ typings */
// WebUSB / Web Bluetooth are not part of the default TS DOM lib.

type UsbEndpoint = { endpointNumber: number; direction: "in" | "out"; type: string };
type UsbAlternate = { endpointNumber?: number; endpoints: UsbEndpoint[]; interfaceClass: number };
type UsbInterface = { interfaceNumber: number; alternate: UsbAlternate };
type UsbConfiguration = { configurationValue: number; interfaces: UsbInterface[] };
type UsbDevice = {
  vendorId: number;
  productId: number;
  productName?: string;
  manufacturerName?: string;
  opened: boolean;
  configuration: UsbConfiguration | null;
  configurations: UsbConfiguration[];
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(value: number): Promise<void>;
  claimInterface(n: number): Promise<void>;
  releaseInterface(n: number): Promise<void>;
  transferOut(endpoint: number, data: BufferSource): Promise<{ status: string }>;
};
type UsbApi = {
  requestDevice(options: { filters: Array<Record<string, number>> }): Promise<UsbDevice>;
  getDevices(): Promise<UsbDevice[]>;
};

type BtCharacteristic = { writeValueWithoutResponse?(v: BufferSource): Promise<void>; writeValue(v: BufferSource): Promise<void>; properties: { write: boolean; writeWithoutResponse: boolean } };
type BtService = { getCharacteristics(): Promise<BtCharacteristic[]> };
type BtServer = { connected: boolean; connect(): Promise<BtServer>; disconnect(): void; getPrimaryServices(): Promise<BtService[]> };
type BtDevice = { id: string; name?: string; gatt?: BtServer; addEventListener(t: string, fn: () => void): void };
type BtApi = {
  requestDevice(options: {
    filters?: Array<Record<string, unknown>>;
    acceptAllDevices?: boolean;
    optionalServices?: string[];
  }): Promise<BtDevice>;
  getAvailability?(): Promise<boolean>;
};

/** Optional hook a desktop / native shell (Electron, Capacitor plugin) can install. */
export type NativePrintBridge = {
  test(host: string, port: number): Promise<boolean>;
  print(host: string, port: number, data: Uint8Array): Promise<void>;
};

function usbApi(): UsbApi | null {
  if (typeof navigator === "undefined") return null;
  return ((navigator as unknown as { usb?: UsbApi }).usb) ?? null;
}
function btApi(): BtApi | null {
  if (typeof navigator === "undefined") return null;
  return ((navigator as unknown as { bluetooth?: BtApi }).bluetooth) ?? null;
}
export function nativeBridge(): NativePrintBridge | null {
  if (typeof window === "undefined") return null;
  return ((window as unknown as { dsmPrintBridge?: NativePrintBridge }).dsmPrintBridge) ?? null;
}

/* ------------------------------------------------------------- support flags */

export function usbSupported() {
  return Boolean(usbApi()) && isSecure();
}
export function bluetoothSupported() {
  return Boolean(btApi()) && isSecure();
}
export function isSecure() {
  if (typeof window === "undefined") return false;
  return window.isSecureContext !== false;
}

/* ----------------------------------------------------------- remembered device */

const REMEMBER_KEY = "dsm.printer.device";

type RememberedDevice =
  | { kind: "usb"; vendorId: number; productId: number; label: string }
  | { kind: "bluetooth"; id: string; label: string };

export function loadRememberedDevice(): RememberedDevice | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(REMEMBER_KEY);
    return raw ? (JSON.parse(raw) as RememberedDevice) : null;
  } catch {
    return null;
  }
}
function rememberDevice(device: RememberedDevice | null) {
  if (typeof window === "undefined") return;
  try {
    if (device) window.localStorage.setItem(REMEMBER_KEY, JSON.stringify(device));
    else window.localStorage.removeItem(REMEMBER_KEY);
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------ live connection */

export type TransportKind = "usb" | "bluetooth" | "lan";
export type ConnectionState = "disconnected" | "connecting" | "connected" | "failed";

type UsbLink = { kind: "usb"; device: UsbDevice; iface: number; endpoint: number; label: string };
type BtLink = { kind: "bluetooth"; device: BtDevice; characteristic: BtCharacteristic; label: string };
type LanLink = { kind: "lan"; host: string; port: number; label: string };
type Link = UsbLink | BtLink | LanLink;

let link: Link | null = null;
let state: ConnectionState = "disconnected";
let lastError: string | null = null;

const listeners = new Set<() => void>();
function emit() {
  for (const fn of listeners) fn();
}
export function subscribeConnection(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function connectionSnapshot() {
  return { state, label: link?.label ?? null, kind: link?.kind ?? null, error: lastError };
}
function setState(next: ConnectionState, error: string | null = null) {
  state = next;
  lastError = error;
  emit();
}

export class PrinterError extends Error {}

/* ------------------------------------------------------------------ USB logic */

function pickUsbEndpoint(device: UsbDevice) {
  const configs = device.configuration ? [device.configuration] : device.configurations;
  for (const config of configs) {
    for (const iface of config.interfaces) {
      const out = iface.alternate.endpoints.find((e) => e.direction === "out" && e.type === "bulk");
      if (out) {
        return { config: config.configurationValue, iface: iface.interfaceNumber, endpoint: out.endpointNumber };
      }
    }
  }
  return null;
}

async function openUsb(device: UsbDevice): Promise<UsbLink> {
  if (!device.opened) await device.open();
  const target = pickUsbEndpoint(device);
  if (!target) throw new PrinterError("This USB device has no printer data channel.");
  if (!device.configuration || device.configuration.configurationValue !== target.config) {
    await device.selectConfiguration(target.config);
  }
  await device.claimInterface(target.iface);
  const label = device.productName || device.manufacturerName || `USB printer ${device.vendorId}:${device.productId}`;
  return { kind: "usb", device, iface: target.iface, endpoint: target.endpoint, label };
}

async function connectUsb(): Promise<Link> {
  const api = usbApi();
  if (!api) throw new PrinterError("This browser does not support USB printing (WebUSB unavailable).");
  if (!isSecure()) throw new PrinterError("USB printing requires a secure (https) connection.");
  let device: UsbDevice;
  try {
    device = await api.requestDevice({ filters: [{ classCode: 7 }, {}] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/cancel|No device selected/i.test(message)) throw new PrinterError("No printer was selected.");
    throw new PrinterError("Permission denied or no USB printer available.");
  }
  const opened = await openUsb(device);
  rememberDevice({ kind: "usb", vendorId: device.vendorId, productId: device.productId, label: opened.label });
  return opened;
}

/* ------------------------------------------------------------ Bluetooth logic */

const PRINTER_SERVICES = [
  "000018f0-0000-1000-8000-00805f9b34fb",
  "0000ff00-0000-1000-8000-00805f9b34fb",
  "0000ffe0-0000-1000-8000-00805f9b34fb",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
];

async function findWritableCharacteristic(server: BtServer) {
  const services = await server.getPrimaryServices();
  for (const service of services) {
    const characteristics = await service.getCharacteristics();
    const writable = characteristics.find((c) => c.properties.write || c.properties.writeWithoutResponse);
    if (writable) return writable;
  }
  return null;
}

async function connectBluetooth(): Promise<Link> {
  const api = btApi();
  if (!api) throw new PrinterError("This browser does not support Bluetooth printing (Web Bluetooth unavailable).");
  if (!isSecure()) throw new PrinterError("Bluetooth printing requires a secure (https) connection.");
  let device: BtDevice;
  try {
    device = await api.requestDevice({ acceptAllDevices: true, optionalServices: PRINTER_SERVICES });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/cancel|chooser/i.test(message)) throw new PrinterError("No printer was selected.");
    throw new PrinterError("Permission denied or Bluetooth is turned off.");
  }
  if (!device.gatt) throw new PrinterError("This Bluetooth device cannot receive print data.");
  const server = await device.gatt.connect();
  const characteristic = await findWritableCharacteristic(server);
  if (!characteristic) throw new PrinterError("No writable printer service found on this Bluetooth device.");
  device.addEventListener("gattserverdisconnected", () => {
    if (link?.kind === "bluetooth") {
      link = null;
      setState("disconnected", "The Bluetooth printer disconnected.");
    }
  });
  const label = device.name || "Bluetooth printer";
  rememberDevice({ kind: "bluetooth", id: device.id, label });
  return { kind: "bluetooth", device, characteristic, label };
}

/* ------------------------------------------------------------------ LAN logic */

export function validateLan(host: string, port: number): string | null {
  const ipOk = /^(\d{1,3}\.){3}\d{1,3}$/.test(host.trim());
  const hostnameOk = /^[a-z0-9][a-z0-9.-]*$/i.test(host.trim());
  if (!host.trim()) return "Enter the printer IP address.";
  if (ipOk) {
    const parts = host.trim().split(".").map(Number);
    if (parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return "That IP address is not valid.";
  } else if (!hostnameOk) {
    return "That IP address or hostname is not valid.";
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) return "The port must be a number between 1 and 65535.";
  return null;
}

async function connectLan(host: string, port: number): Promise<Link> {
  const invalid = validateLan(host, port);
  if (invalid) throw new PrinterError(invalid);
  const bridge = nativeBridge();
  if (!bridge) {
    throw new PrinterError(
      "Web browsers cannot open a direct network connection to a printer. Install the De Silva Mini Mart desktop/Android app, or use USB, Bluetooth or the system print dialog.",
    );
  }
  const reachable = await bridge.test(host.trim(), port).catch(() => false);
  if (!reachable) throw new PrinterError(`Could not reach the printer at ${host.trim()}:${port}.`);
  return { kind: "lan", host: host.trim(), port, label: `${host.trim()}:${port}` };
}

/* ------------------------------------------------------------------ public API */

export async function connectPrinter(
  kind: TransportKind,
  lan?: { host: string; port: number },
): Promise<{ ok: true; label: string } | { ok: false; error: string }> {
  setState("connecting");
  try {
    await disconnectPrinter({ silent: true });
    const next =
      kind === "usb"
        ? await connectUsb()
        : kind === "bluetooth"
          ? await connectBluetooth()
          : await connectLan(lan?.host ?? "", lan?.port ?? 9100);
    link = next;
    setState("connected");
    return { ok: true, label: next.label };
  } catch (error) {
    link = null;
    const message = error instanceof Error ? error.message : "The printer connection failed.";
    setState("failed", message);
    return { ok: false, error: message };
  }
}

/** Silently re-attach a previously authorised USB printer after a reload. */
export async function restoreConnection(kind: TransportKind): Promise<boolean> {
  if (link) return true;
  const remembered = loadRememberedDevice();
  if (kind !== "usb" || remembered?.kind !== "usb") return false;
  const api = usbApi();
  if (!api) return false;
  try {
    const devices = await api.getDevices();
    const match = devices.find(
      (d) => d.vendorId === remembered.vendorId && d.productId === remembered.productId,
    );
    if (!match) return false;
    link = await openUsb(match);
    setState("connected");
    return true;
  } catch {
    return false;
  }
}

export async function disconnectPrinter(opts?: { silent?: boolean }) {
  const current = link;
  link = null;
  try {
    if (current?.kind === "usb") {
      await current.device.releaseInterface(current.iface).catch(() => undefined);
      await current.device.close().catch(() => undefined);
    } else if (current?.kind === "bluetooth") {
      current.device.gatt?.disconnect();
    }
  } catch {
    /* ignore */
  }
  if (!opts?.silent) {
    rememberDevice(null);
    setState("disconnected");
  }
}

export function isConnected(kind?: TransportKind) {
  if (!link) return false;
  return kind ? link.kind === kind : true;
}

/** Writes an ESC/POS job to the live connection. */
export async function printRaw(receipt: string, paper: "58" | "80"): Promise<void> {
  if (!link) throw new PrinterError("The printer is not connected.");
  const job = buildEscPosJob(receipt, paper);

  if (link.kind === "usb") {
    for (const chunk of chunkJob(job, 4096)) {
      const result = await link.device.transferOut(link.endpoint, chunk);
      if (result.status !== "ok") throw new PrinterError("The USB printer rejected the print job.");
    }
    return;
  }

  if (link.kind === "bluetooth") {
    for (const chunk of chunkJob(job, 180)) {
      if (link.characteristic.properties.writeWithoutResponse && link.characteristic.writeValueWithoutResponse) {
        await link.characteristic.writeValueWithoutResponse(chunk);
      } else {
        await link.characteristic.writeValue(chunk);
      }
      await new Promise((r) => setTimeout(r, 20));
    }
    return;
  }

  const bridge = nativeBridge();
  if (!bridge) throw new PrinterError("The network print bridge is no longer available.");
  await bridge.print(link.host, link.port, job);
}
