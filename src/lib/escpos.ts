/**
 * ESC/POS encoder for Bluetooth thermal printers.
 *
 * Input is the same plain-text receipt the system print dialog uses
 * (see receipt.ts), so both transports print identical content.
 * Output is codepage-safe ASCII: the peso sign and accents are
 * transliterated because cheap thermal printers vary in codepage support.
 */

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

/** Printable characters per line: 58mm ≈ 32, 80mm ≈ 48 (Font A). */
export function escposLineWidth(paper: "58" | "80"): number {
  return paper === "80" ? 48 : 32;
}

function sanitize(text: string): string {
  return text
    .replace(/₱/g, "P")
    .replace(/[–—]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, "...")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // strip accents: ñ -> n, é -> e
    .replace(/[^\x20-\x7e]/g, "?");
}

function asciiBytes(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) out.push(text.charCodeAt(i) & 0x7f);
  return out;
}

const isSeparator = (line: string) => /^[=\-]{8,}$/.test(line.trim());

export function encodeEscPosReceipt(receipt: string, paper: "58" | "80"): Uint8Array {
  const width = escposLineWidth(paper);
  const bytes: number[] = [];

  const push = (...b: number[]) => bytes.push(...b);
  const text = (s: string) => push(...asciiBytes(sanitize(s)));
  const newline = () => push(LF);
  const align = (mode: 0 | 1) => push(ESC, 0x61, mode); // ESC a
  const bold = (on: boolean) => push(ESC, 0x45, on ? 1 : 0); // ESC E
  // GS ! — double height only, so the full store name still fits the line.
  const size = (double: boolean) => push(GS, 0x21, double ? 0x01 : 0x00);

  push(ESC, 0x40); // ESC @ — initialize
  push(ESC, 0x74, 0x00); // ESC t 0 — PC437 codepage

  const lines = receipt.split("\n");
  let storeNamePrinted = false;
  let previousLabel = "";

  for (const rawLine of lines) {
    const line = sanitize(rawLine);
    const trimmed = line.trim();
    const leadingSpaces = line.length - line.trimStart().length;
    // Lines the text formatter padded to center them.
    const wasCentered = trimmed.length > 0 && leadingSpaces >= 2 && !isSeparator(line);

    if (wasCentered) {
      align(1);
      if (!storeNamePrinted) {
        // First centered line is the store name header.
        bold(true);
        size(true);
        text(trimmed.slice(0, width));
        size(false);
        bold(false);
        storeNamePrinted = true;
      } else {
        bold(true);
        text(trimmed.slice(0, width));
        bold(false);
      }
      newline();
      align(0);
    } else if (trimmed.startsWith("TOTAL") || previousLabel === "ORDER:") {
      bold(true);
      text(line.slice(0, width));
      bold(false);
      newline();
    } else {
      text(line.slice(0, width));
      newline();
    }
    previousLabel = trimmed;
  }

  push(LF, LF, LF, LF); // feed clear of the tear bar / cutter
  push(GS, 0x56, 0x42, 0x00); // GS V B 0 — partial cut (ignored if no cutter)

  return new Uint8Array(bytes);
}
