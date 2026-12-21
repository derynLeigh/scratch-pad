/**
 * Secret Message decoder.
 *
 * Fetches a published Google Doc containing a table of
 * (x-coordinate, Character, y-coordinate) rows, rebuilds the character grid
 * and prints it. (0, 0) is the bottom-left corner: x grows to the right and
 * y grows upwards, so rows are printed from the highest y down to 0.
 *
 * Run (Node 22.18+ / 24+, no dependencies):
 *   node secretMessage.ts "<published Google Doc URL>"
 */

import { pathToFileURL } from "node:url";

interface Cell {
  x: bigint;
  y: bigint;
  char: string;
}

const DEFAULT_URL =
  "https://docs.google.com/document/d/e/2PACX-1vTMOmshQe8YvaRXi6gEPKKlsC6UpFJSMAk4mQjLm_u1gmHdVVTaeh7nBNFBRlui0sTZ-snGwZM4DBCT/pub";

export async function printSecretMessage(url: string): Promise<void> {
  const html = await fetchDocument(url);
  const cells = parseCells(html);
  console.log(render(cells));
}

async function fetchDocument(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch document: HTTP ${response.status}`);
  }
  return response.text();
}

// ---------------------------------------------------------------------------
// Step 2: Parse
// ---------------------------------------------------------------------------
export function parseCells(html: string): Cell[] {
  const rows = [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/gis)]
    .map(([, rowHtml]) =>
      [...rowHtml.matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/gis)].map(([, c]) =>
        cleanCellText(c),
      ),
    )
    .filter((row) => row.length > 0);

  if (rows.length === 0) {
    throw new Error("No table found in document");
  }

  // Locate columns by header name so column order doesn't matter.
  const [header, ...data] = rows;
  const col = (name: string): number => {
    const i = header.findIndex((h) => h.toLowerCase() === name);
    if (i === -1) throw new Error(`Missing column '${name}' in header`);
    return i;
  };
  const xCol = col("x-coordinate");
  const yCol = col("y-coordinate");
  const charCol = col("character");

  return data.map((row) => {
    if (!row[xCol] || !row[yCol]) {
      throw new Error(`Invalid coordinates in row: ${JSON.stringify(row)}`);
    }
    const x = parseCoordinate(row[xCol], row);
    const y = parseCoordinate(row[yCol], row);
    return { x, y, char: row[charCol] || " " };
  });
}

function parseCoordinate(raw: string, row: string[]): bigint {
  if (!/^\d+$/.test(raw)) {
    throw new Error(`Invalid coordinates in row: ${JSON.stringify(row)}`);
  }
  return BigInt(raw);
}

/** Strips HTML tags, decodes entities and trims whitespace. */
function cleanCellText(cellHtml: string): string {
  return decodeEntities(cellHtml.replace(/<[^>]+>/g, "")).trim();
}

function decodeEntities(text: string): string {
  const named: Record<string, string> = {
    nbsp: " ",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    amp: "&",
  };
  return text.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (match, entity: string) => {
      if (entity[0] === "#") {
        const hex = entity[1].toLowerCase() === "x";
        return String.fromCodePoint(
          parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10),
        );
      }
      return named[entity.toLowerCase()] ?? match;
    },
  );
}

// ---------------------------------------------------------------------------
// Step 3: Render
// ---------------------------------------------------------------------------
export function render(cells: Cell[]): string {
  if (cells.length === 0) return "";

  let maxX = 0n;
  let maxY = 0n;
  const rows = new Map<bigint, Map<bigint, string>>();
  const seenCoordinates = new Set<string>();

  for (const { x, y, char } of cells) {
    const key = `${x},${y}`;
    if (seenCoordinates.has(key)) {
      throw new Error(`Duplicate coordinate detected: (${x},${y})`);
    }
    seenCoordinates.add(key);

    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    const row = rows.get(y);
    if (row) {
      row.set(x, char);
    } else {
      rows.set(y, new Map([[x, char]]));
    }
  }

  const lines: string[] = [];
  for (let y = maxY; y >= 0n; y -= 1n) {
    const row = rows.get(y);
    const chars: string[] = [];
    for (let x = 0n; x <= maxX; x += 1n) {
      chars.push(row?.get(x) ?? " ");
    }
    lines.push(chars.join(""));
    if (y === 0n) break;
  }
  return lines.join("\n");
}

// Run directly: node secretMessage.ts [url]
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  printSecretMessage(process.argv[2] ?? DEFAULT_URL).catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
