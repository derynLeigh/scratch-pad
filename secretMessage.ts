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
  x: number;
  y: number;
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
    const x = Number(row[xCol]);
    const y = Number(row[yCol]);
    if (
      !row[xCol] ||
      !row[yCol] ||
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      x < 0 ||
      y < 0
    ) {
      throw new Error(`Invalid coordinates in row: ${JSON.stringify(row)}`);
    }
    return { x, y, char: row[charCol] || " " };
  });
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

  // A loop rather than Math.max(...arr), which overflows the stack on very
  // large inputs.
  let maxX = 0;
  let maxY = 0;
  for (const { x, y } of cells) {
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  // Each cell holds a string, not a UTF-16 code unit, so characters outside
  // the BMP are never split.
  const grid: string[][] = Array.from({ length: maxY + 1 }, () =>
    Array<string>(maxX + 1).fill(" "),
  );
  const seenCoordinates = new Set<string>();
  for (const { x, y, char } of cells) {
    const key = `${x},${y}`;
    if (!seenCoordinates.add(key)) {
      throw new Error(`Duplicate coordinate detected: (${x},${y})`);
    }
    grid[y][x] = char;
  }

  // y increases upwards, so the top line of output is the highest y.
  return grid
    .reverse()
    .map((row) => row.join(""))
    .join("\n");
}

// Run directly: node secretMessage.ts [url]
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  printSecretMessage(process.argv[2] ?? DEFAULT_URL).catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
