/**
 * Direct Bluetooth thermal printing via Web Bluetooth (Chrome on Android).
 *
 * Cheap ESC/POS printers expose a handful of well-known GATT services.
 * We ask for all of them as optional services, connect, then scan for a
 * writable characteristic — preferring the known write characteristics.
 *
 * The live connection is module state: auto-print reuses it and never
 * opens the device picker (that needs a user tap in Admin -> Printer).
 */

/* Minimal Web Bluetooth types (not in the DOM lib used by this project). */
type BtCharacteristic = {
  uuid: string;
  properties: { write: boolean; writeWithoutResponse: boolean };
  writeValue: (value: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
};
type BtService = {
  getCharacteristics: () => Promise<BtCharacteristic[]>;
};
type BtServer = {
  connected: boolean;
  connect: () => Promise<BtServer>;
  disconnect: () => void;
  getPrimaryService: (service: string | number) => Promise<BtService>;
  getPrimaryServices: () => Promise<BtService[]>;
};
type BtDevice = {
  id: string;
  name?: string;
  gatt?: BtServer;
  addEventListener: (type: "gattserverdisconnected", listener: () => void) => void;
};
type BluetoothApi = {
  requestDevice: (options: {
    acceptAllDevices?: boolean;
    optionalServices?: Array<string | number>;
  }) => Promise<BtDevice>;
  getDevices?: () => Promise<BtDevice[]>;
};

function bluetoothApi(): BluetoothApi | undefined {
  if (typeof navigator === "undefined") return undefined;
  return (navigator as unknown as { bluetooth?: BluetoothApi }).bluetooth;
}

export function isWebBluetoothAvailable(): boolean {
  return Boolean(bluetoothApi());
}

/** GATT services used by common thermal printer chipsets. */
const PRINTER_SERVICES: Array<string | number> = [
  0x18f0, // most 58mm ESC/POS printers
  0xffe0, // HM-10 style serial modules
  0xae30, // newer BLE printer modules
  "0000ff00-0000-1000-8000-00805f9b34fb", // generic serial
  "49535343-fe7d-4ae5-8fa9-9fafd205e455", // ISSC transparent UART
];

/** Known write characteristics, in preference order. */
const WRITE_CHARACTERISTICS = [
  "00002af1-0000-1000-8000-00805f9b34fb",
  "0000ffe1-0000-1000-8000-00805f9b34fb",
  "0000ae01-0000-1000-8000-00805f9b34fb",
  "0000ff02-0000-1000-8000-00805f9b34fb",
  "49535343-8841-43f4-a8d4-ecbe34729bb3",
];

export type BluetoothPrinterState = {
  connected: boolean;
  deviceId: string;
  deviceName: string;
};

let device: BtDevice | null = null;
let characteristic: BtCharacteristic | null = null;
let writeQueue: Promise<void> = Promise.resolve();
const listeners = new Set<(state: BluetoothPrinterState) => void>();

export function getBluetoothPrinterState(): BluetoothPrinterState {
  return {
    connected: Boolean(device?.gatt?.connected && characteristic),
    deviceId: device?.id ?? "",
    deviceName: device?.name ?? "",
  };
}

export function subscribeBluetoothPrinter(
  listener: (state: BluetoothPrinterState) => void,
): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify() {
  const state = getBluetoothPrinterState();
  for (const listener of listeners) listener(state);
}

function friendlyError(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotFoundError") {
    return "No printer was selected. Make sure the printer is on, in range, and not connected to another phone, then try again.";
  }
  if (name === "SecurityError") {
    return "Bluetooth is blocked on this page. Open the site in Chrome on Android over HTTPS and allow Bluetooth.";
  }
  if (name === "NetworkError") {
    return "Could not connect to the printer. Check that it is on, charged, and close to this device.";
  }
  return error instanceof Error && error.message
    ? error.message
    : "Bluetooth connection failed. Please try again.";
}

async function findWritableCharacteristic(server: BtServer): Promise<BtCharacteristic | null> {
  const writable: BtCharacteristic[] = [];
  const collect = async (service: BtService) => {
    try {
      for (const c of await service.getCharacteristics()) {
        if (c.properties.write || c.properties.writeWithoutResponse) writable.push(c);
      }
    } catch {
      /* service without readable characteristics — skip */
    }
  };

  for (const serviceId of PRINTER_SERVICES) {
    try {
      await collect(await server.getPrimaryService(serviceId));
    } catch {
      /* printer does not expose this service */
    }
    if (writable.length > 0) break;
  }
  if (writable.length === 0) {
    // Last resort: scan every service the printer exposes.
    try {
      for (const service of await server.getPrimaryServices()) await collect(service);
    } catch {
      /* ignore */
    }
  }

  for (const uuid of WRITE_CHARACTERISTICS) {
    const match = writable.find((c) => c.uuid.toLowerCase() === uuid);
    if (match) return match;
  }
  return writable[0] ?? null;
}

async function connectDevice(
  next: BtDevice,
): Promise<{ ok: true; deviceId: string; deviceName: string } | { ok: false; error: string }> {
  try {
    if (!next.gatt) {
      return { ok: false, error: "That device does not support Bluetooth LE printing." };
    }
    const server = await next.gatt.connect();
    const found = await findWritableCharacteristic(server);
    if (!found) {
      server.disconnect();
      return {
        ok: false,
        error:
          "Connected, but no printable Bluetooth service was found on that device. It may not be an ESC/POS thermal printer.",
      };
    }
    device = next;
    characteristic = found;
    next.addEventListener("gattserverdisconnected", () => {
      if (device === next) {
        characteristic = null;
        notify();
      }
    });
    notify();
    return { ok: true, deviceId: next.id, deviceName: next.name ?? "Bluetooth printer" };
  } catch (error) {
    return { ok: false, error: friendlyError(error) };
  }
}

/**
 * Opens the browser device picker. Must be called from a user tap
 * (Admin -> Printer -> Connect printer); never from auto-print.
 */
export async function connectBluetoothPrinter(): Promise<
  { ok: true; deviceId: string; deviceName: string } | { ok: false; error: string }
> {
  const bluetooth = bluetoothApi();
  if (!bluetooth) {
    return {
      ok: false,
      error:
        "This browser cannot use Bluetooth printers. Use Chrome on an Android phone or tablet (iPhone/iPad browsers do not support Web Bluetooth).",
    };
  }
  try {
    // acceptAllDevices: many cheap printers do not advertise their service
    // UUID, so filtering by service would hide them from the picker.
    const picked = await bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: PRINTER_SERVICES,
    });
    return connectDevice(picked);
  } catch (error) {
    return { ok: false, error: friendlyError(error) };
  }
}

/**
 * Silent reconnect to a previously paired printer (no picker).
 * Used by auto-print and manual print when the connection dropped.
 */
export async function reconnectBluetoothPrinter(
  deviceId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (getBluetoothPrinterState().connected) return { ok: true };
  const bluetooth = bluetoothApi();
  if (!bluetooth?.getDevices || !deviceId) {
    return {
      ok: false,
      error: "Printer is not connected. Open Admin -> Printer and tap Connect printer first.",
    };
  }
  try {
    const known = await bluetooth.getDevices();
    const match = known.find((d) => d.id === deviceId);
    if (!match) {
      return {
        ok: false,
        error: "Printer is not connected. Open Admin -> Printer and tap Connect printer first.",
      };
    }
    const result = await connectDevice(match);
    return result.ok ? { ok: true } : result;
  } catch {
    return {
      ok: false,
      error: "Printer is not connected. Open Admin -> Printer and tap Connect printer first.",
    };
  }
}

export function disconnectBluetoothPrinter() {
  try {
    device?.gatt?.disconnect();
  } catch {
    /* already gone */
  }
  characteristic = null;
  notify();
}

const CHUNK_BYTES = 128; // small chunks: cheap printers choke on large writes
const CHUNK_DELAY_MS = 20;

async function writeChunk(chunk: Uint8Array) {
  const target = characteristic;
  if (!target) throw new Error("Printer disconnected");
  const payload = chunk.slice(); // own buffer per write
  if (target.properties.writeWithoutResponse && target.writeValueWithoutResponse) {
    try {
      await target.writeValueWithoutResponse(payload);
      return;
    } catch {
      /* fall through to write-with-response */
    }
  }
  await target.writeValue(payload);
}

/** Writes ESC/POS bytes, chunked and serialized so jobs never interleave. */
export function writeToBluetoothPrinter(
  bytes: Uint8Array,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const job = async (): Promise<{ ok: true } | { ok: false; error: string }> => {
    if (!getBluetoothPrinterState().connected) {
      return {
        ok: false,
        error: "Printer is not connected. Open Admin -> Printer and tap Connect printer first.",
      };
    }
    try {
      for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES) {
        await writeChunk(bytes.subarray(offset, offset + CHUNK_BYTES));
        if (offset + CHUNK_BYTES < bytes.length) {
          await new Promise((resolve) => setTimeout(resolve, CHUNK_DELAY_MS));
        }
      }
      return { ok: true };
    } catch (error) {
      characteristic = null;
      notify();
      return {
        ok: false,
        error: `Printing stopped partway: ${friendlyError(error)} Check the printer and reprint the order.`,
      };
    }
  };
  const result = writeQueue.then(job, job);
  writeQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
