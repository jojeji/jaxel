/**
 * JSONL (JSON Lines / NDJSON) -> DocNode import, view-only (docs/entscheidungen.md "Grilling:
 * JSONL (MongoDB-Logs) nur ansehen").
 *
 * Mapping: exactly like a JSON array on the top level (json-import.ts, `buildRoot`) — a synthetic
 * `$root` (`jsonArray`) with one child per record, each named `$root` too. Tree, search, paths
 * (`$root[3].attr.x`) and copy actions therefore need no JSONL special case. Every line goes
 * through the same hand-written JSON parser (no `JSON.parse` normalisation).
 *
 * Lines: LF or CRLF, a BOM at the start and a missing final newline are fine; empty and
 * whitespace-only lines are skipped (and do not count as records). A line that is not valid JSON
 * does NOT fail the import: it becomes a `$root` node at its position with the raw line text as
 * `value` and `invalidLine` (1-based file line + parser message), so the rest stays readable.
 */

import { createNode, type DocNode } from "../model/node.js";
import { parseJsonRecord } from "./json-import.js";

const RECORD_NAME = "$root";

export interface ParseJsonlResult {
  root: DocNode;
  /** Character offset in the (BOM-stripped) text at which each node starts; same shape as
   * `jsonSourceOffsets`. A record starts at its first non-blank character. */
  offsets: Map<DocNode, number>;
  /** The nodes of the lines that were not valid JSON, in file order. */
  invalid: DocNode[];
}

export function parseJsonlWithOffsets(source: string): ParseJsonlResult {
  const bom = source.charCodeAt(0) === 0xfeff ? 1 : 0;
  const offsets = new Map<DocNode, number>();
  const invalid: DocNode[] = [];
  const children: DocNode[] = [];

  let lineStart = bom;
  let lineNumber = 0;
  while (lineStart <= source.length) {
    lineNumber++;
    const newline = source.indexOf("\n", lineStart);
    const lineEnd = newline === -1 ? source.length : newline;
    // CRLF: the CR belongs to the line break, not to the line.
    const textEnd = lineEnd > lineStart && source.charCodeAt(lineEnd - 1) === 0x0d ? lineEnd - 1 : lineEnd;
    const line = source.slice(lineStart, textEnd);
    if (line.trim() !== "") {
      const base = lineStart;
      try {
        children.push(
          parseJsonRecord(RECORD_NAME, line, (node, at) => {
            offsets.set(node, base + at);
            return node;
          }),
        );
      } catch (error) {
        const node = createNode({
          name: RECORD_NAME,
          value: line,
          jsonType: "string",
          invalidLine: { line: lineNumber, message: error instanceof Error ? error.message : String(error) },
        });
        offsets.set(node, base);
        invalid.push(node);
        children.push(node);
      }
    }
    if (newline === -1) break;
    lineStart = newline + 1;
  }

  const root = createNode({ name: RECORD_NAME, synthetic: true, jsonArray: true, children });
  offsets.set(root, 0);
  return { root, offsets, invalid };
}

/** Parses JSONL text into the shared tree (see the file comment). Never throws on bad lines. */
export function parseJsonl(source: string): { root: DocNode } {
  return { root: parseJsonlWithOffsets(source).root };
}
