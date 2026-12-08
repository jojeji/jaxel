/**
 * Detects the indentation unit a text file (XML or JSON) is written with, so that nodes Jaxel
 * re-serializes after an edit match the rest of the file (docs/entscheidungen.md "Einrückung
 * einstellbar, aus Datei erkannt").
 *
 * Deliberately simple and majority-based, because lines inside multi-line values, comments or
 * CDATA and attribute-aligned continuation lines are indistinguishable from structure without a
 * parse — they just must not tip the result:
 * - Kind: every indented line votes "tab" (starts with a tab) or "spaces"; the majority wins
 *   (a tie goes to spaces).
 * - Width (spaces): between consecutive non-blank lines that both start with spaces (a
 *   non-indented line counts as 0), every indent *increase* of 1..8 columns is one vote for that
 *   width. The most frequent width wins; on a tie the smaller one.
 *
 * Returns the unit ("\t" or n spaces), or `null` when nothing can be told — minified/single-line
 * text or no indented line at all. Only the first {@link SCAN_LIMIT} characters are looked at:
 * the result is a statistical vote, and files can be several 100 MB.
 */

const SCAN_LIMIT = 1_000_000;
const MAX_WIDTH = 8;

export function detectIndent(text: string): string | null {
  const lines = text.slice(0, SCAN_LIMIT).split(/\r\n|\n|\r/);
  let tabLines = 0;
  let spaceLines = 0;
  const widthVotes = new Array<number>(MAX_WIDTH + 1).fill(0);
  let previous = 0; // leading spaces of the previous non-blank line

  for (const line of lines) {
    if (line.trim() === "") continue;
    const first = line[0];
    if (first === "\t") tabLines++;
    else if (first === " ") spaceLines++;
    let spaces = 0;
    while (line[spaces] === " ") spaces++;
    const increase = spaces - previous;
    if (increase >= 1 && increase <= MAX_WIDTH) widthVotes[increase]!++;
    previous = spaces;
  }

  if (tabLines === 0 && spaceLines === 0) return null;
  if (tabLines > spaceLines) return "\t";

  let best = 0;
  for (let width = 1; width <= MAX_WIDTH; width++) {
    if (widthVotes[width]! > (widthVotes[best] ?? 0)) best = width;
  }
  return best === 0 ? null : " ".repeat(best);
}
