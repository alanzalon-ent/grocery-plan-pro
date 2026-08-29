/**
 * ESC/POS command builder.
 * Turns the existing receipt text (from src/lib/receipt.ts) into raw bytes a
 * thermal printer understands. No order data is created or changed here.
 */

const ESC = 0x1b;
const GS = 0x1d;

function encodeText(text: string): Uint8Array {
  // Thermal printers use single-byte code pages; map to CP437-safe ASCII.
  const clean = text
    .replace(/[₱]/g, "P")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"');
  const out = new Uint8Array(clean.length);
  for (let i = 0; i < clean.length; i += 1) {
    const code = clean.charCodeAt(i);
    out[i] = code < 256 ? code : 0x3f; // '?'
  }
  return out;
}

function concat(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/** Full ESC/POS job: init, set width for the paper size, print, feed, cut. */
export function buildEscPosJob(receipt: string, paper: "58" | "80"): Uint8Array {
  const body = receipt.replace(/\r?\n/g, "\n").concat("\n");
  return concat([
    new Uint8Array([ESC, 0x40]), // initialise
    new Uint8Array([ESC, 0x74, 0x00]), // code page CP437
    new Uint8Array([ESC, 0x61, 0x00]), // left align
    // character size normal; 58 mm printers default to 32 cols, 80 mm to 42
    new Uint8Array([GS, 0x21, 0x00]),
    encodeText(body),
    new Uint8Array([0x0a, 0x0a, 0x0a]), // feed
    new Uint8Array([GS, 0x56, 0x42, 0x00]), // partial cut (ignored if unsupported)
  ]);
}

/** Split a job into chunks small enough for BLE / USB bulk writes. */
export function chunkJob(job: Uint8Array, size: number): Uint8Array[] {
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < job.length; i += size) {
    chunks.push(job.slice(i, i + size));
  }
  return chunks;
}

export const PAPER_COLUMNS: Record<"58" | "80", number> = { "58": 32, "80": 42 };
