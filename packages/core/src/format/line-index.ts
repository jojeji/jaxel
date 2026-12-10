/**
 * File line of a tree node — for the line-number gutter of the tree view (docs/entscheidungen.md
 * "2026-12-10 — Grilling: Baum-Einzug, Kindanzahl, Zeilennummern im Baum").
 *
 * The line is the one the node STARTS on in the file text (1-based, the numbering of the source
 * view). XML and JSON nodes carry `byteRange` = UTF-8 byte span in the document's `sourceText`, so
 * the line comes from a table of line-start byte offsets, built once per source text and searched
 * with a binary search per visible row. A node without a `byteRange` (new, changed, or an
 * ancestor of a change until the next save re-syncs the ranges) has no position in the file text
 * and yields `null`.
 *
 * JSONL carries no byte ranges (view-only, never re-saved): a record's line comes from scanning
 * the text with the importer's own rule (blank lines are skipped, every other line is one record),
 * paired with the root's children by index. Everything below a record sits on the record's line.
 */

import type { DocFormat } from "../model/document.js";
import type { DocNode } from "../model/node.js";

/** Byte offset of the first byte of every line of `text` (UTF-8, `\n` ends a line; a CR stays
 * with the line it ends). Always starts with 0, also for the empty text. */
export function buildLineStarts(text: string): Uint32Array {
  // 0x0A never occurs inside a multi-byte UTF-8 sequence, so scanning the bytes is exact.
  const bytes = new TextEncoder().encode(text);
  let count = 1;
  for (let i = bytes.indexOf(0x0a); i !== -1; i = bytes.indexOf(0x0a, i + 1)) count++;
  const starts = new Uint32Array(count);
  let at = 1;
  for (let i = bytes.indexOf(0x0a); i !== -1; i = bytes.indexOf(0x0a, i + 1)) starts[at++] = i + 1;
  return starts;
}

/** 1-based line containing the byte `offset` (binary search over `buildLineStarts`). */
export function lineAtByteOffset(starts: Uint32Array, offset: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >>> 1;
    if (starts[middle]! <= offset) low = middle;
    else high = middle - 1;
  }
  return low + 1;
}

/** 1-based file line of every JSONL record, in file order — the same records, in the same order,
 * as `parseJsonl` puts under the root (blank and whitespace-only lines are not records). */
export function jsonlRecordLines(text: string): number[] {
  const lines: number[] = [];
  let lineStart = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  let lineNumber = 0;
  while (lineStart <= text.length) {
    lineNumber++;
    const newline = text.indexOf("\n", lineStart);
    const lineEnd = newline === -1 ? text.length : newline;
    const textEnd = lineEnd > lineStart && text.charCodeAt(lineEnd - 1) === 0x0d ? lineEnd - 1 : lineEnd;
    if (text.slice(lineStart, textEnd).trim() !== "") lines.push(lineNumber);
    if (newline === -1) break;
    lineStart = newline + 1;
  }
  return lines;
}

/** What `lineOf` needs of a tree row: the node and its chain of ancestors, root first. */
export interface LinePosition {
  node: DocNode;
  ancestors: readonly DocNode[];
}

export interface TreeLineLookup {
  /** Number of lines of the file (a trailing line break does not open another one), at least 1.
   * The gutter is as wide as the digits of this. */
  lineCount: number;
  /** 1-based file line the node starts on, `null` when it has no valid position in the text. */
  lineOf(position: LinePosition): number | null;
}

/**
 * The lookup for one document revision of `text` (the document's `sourceText`, which the nodes'
 * byteRanges index into). Cost: one pass over the text now, a binary search per `lineOf`.
 * `root` is only used for JSONL, to pair its records with their lines.
 */
export function createTreeLineLookup(format: DocFormat, text: string, root: DocNode): TreeLineLookup {
  const starts = buildLineStarts(text);
  const endsWithBreak = text.endsWith("\n");
  const lineCount = Math.max(1, starts.length - (endsWithBreak ? 1 : 0));

  if (format === "jsonl") {
    const lines = jsonlRecordLines(text);
    const recordLine = new Map<DocNode, number>();
    root.children.forEach((record, index) => {
      const line = lines[index];
      if (line !== undefined) recordLine.set(record, line);
    });
    return {
      lineCount,
      lineOf({ node, ancestors }) {
        // The record is the root's child on the way down to the node (or the node itself); the
        // synthetic root has no line of its own.
        const record = ancestors.length === 0 ? null : (ancestors[1] ?? node);
        return record ? (recordLine.get(record) ?? null) : null;
      },
    };
  }

  return {
    lineCount,
    lineOf({ node }) {
      const range = node.byteRange;
      return range ? lineAtByteOffset(starts, range[0]) : null;
    },
  };
}
