/**
 * DocNode -> JSON export. Reverses the mapping described in `json-import.ts` and
 * docs/entscheidungen.md #4: sibling nodes that share a name are folded back into a JSON array;
 * differently-named children of a node become that node's object properties; `jsonType` decides
 * how a leaf's `value` is written back out (raw number text, escaped string, or a bare
 * true/false/null literal).
 */

import type { DocNode, JsonPrimitiveType } from "../model/node.js";

export interface JsonExportDoc {
  root: DocNode;
  /** e.g. "  " or "\t". */
  indent: string;
  /** The text around the value in the file this document came from (see `jsonFrameOf`); when
   * given, the output keeps the file's leading/trailing whitespace and line ending. */
  frame?: JsonFrame;
}

/**
 * What of a JSON file lies outside its single top-level value: the whitespace before and after it
 * (most importantly the final newline) and the file's line ending. Carried over by every save so
 * that neither a full re-serialization nor a minimal one changes it.
 */
export interface JsonFrame {
  lead: string;
  tail: string;
  /** "\r\n" if the file's first line break is one, else "\n". */
  eol: string;
}

const JSON_WS = new Set([" ", "\t", "\n", "\r"]);

export function jsonFrameOf(source: string): JsonFrame {
  let start = 0;
  while (start < source.length && JSON_WS.has(source[start]!)) start++;
  let end = source.length;
  while (end > start && JSON_WS.has(source[end - 1]!)) end--;
  const firstBreak = source.indexOf("\n");
  return {
    lead: source.slice(0, start),
    tail: source.slice(end),
    eol: firstBreak > 0 && source[firstBreak - 1] === "\r" ? "\r\n" : "\n",
  };
}

/** Layout of the text the writers below produce. `indent: null` = compact (no line breaks). */
interface Style {
  indent: string | null;
  eol: string;
  colon: string;
  /** Between two entries/items of a compact container. */
  comma: string;
}

/** Original text bytes for the minimal-invasive save: a node with a `byteRange` is copied from it. */
interface ByteSource {
  bytes: Uint8Array;
  decoder: InstanceType<typeof TextDecoder>;
}

/**
 * Serializes a DocNode tree back to JSON text, completely (no original text involved).
 *
 * If `root.synthetic` and `root.name === "$root"`, the invented wrapper is stripped so the
 * output is again a bare array/primitive/multi-key object (whatever the original root was) with
 * no enclosing `{"$root": ...}`. Any other root (including the "real key, but had to be flagged
 * synthetic because its value didn't collapse to one node" case from json-import.ts) is written
 * back as `{"<root.name>": <root's own value>}`.
 */
export function serializeJson(doc: JsonExportDoc): string {
  const style: Style = { indent: doc.indent, eol: doc.frame?.eol ?? "\n", colon: ": ", comma: "," };
  return `${doc.frame?.lead ?? ""}${documentText(doc.root, style)}${doc.frame?.tail ?? ""}`;
}

/**
 * Minimal-invasive JSON save (docs/entscheidungen.md "Format erhalten ..."), the JSON twin of
 * `serializeXmlMinimal`: a node that still has its `byteRange` (the span of its value in `source`)
 * is copied from `source` verbatim — odd layout, `[1, 2, 3]` on one line, line endings and all —
 * and only nodes without one (new, edited, or an ancestor of an edit) are written fresh from the
 * model, recursing into their children by the same rule. Same caller contract as the XML twin: the
 * CommandBus clears the byteRange of every ancestor of a change.
 *
 * `indent` is the style fresh text is written in: the file's own indentation, or `null` for a file
 * that has none (minified) — then fresh text is compact, with the file's own spacing after `:` and
 * `,`. A rewritten object writes its keys itself (`"key": <value>`), so a key's original
 * spelling and the spacing around the colon of an unchanged sibling inside it are not kept.
 * Whitespace before/after the top-level value (final newline) and the line ending are kept.
 */
export function serializeJsonMinimal(source: string, doc: { root: DocNode; indent: string | null }): string {
  // The root's span is its value; with a span left, nothing in the tree changed at all.
  if (doc.root.byteRange) return source;
  const frame = jsonFrameOf(source);
  const compact = doc.indent === null ? sniffCompactSpacing(source) : null;
  const style: Style = {
    indent: doc.indent,
    eol: frame.eol,
    colon: compact?.colon ?? ": ",
    comma: compact?.comma ?? ",",
  };
  const byteSource: ByteSource = { bytes: new TextEncoder().encode(source), decoder: new TextDecoder() };
  return `${frame.lead}${documentText(doc.root, style, byteSource)}${frame.tail}`;
}

/** Whether a minified file writes a space after `:` and `,` — judged by the first 64 KB. */
function sniffCompactSpacing(source: string): { colon: string; comma: string } {
  const sample = source.slice(0, 65536);
  const tally = (pattern: RegExp): number => {
    let balance = 0;
    for (const match of sample.matchAll(pattern)) balance += match[1] ? 1 : -1;
    return balance;
  };
  return {
    colon: tally(/":( ?)/g) > 0 ? ": " : ":",
    comma: tally(/,( ?)["[{\dtfn-]/g) > 0 ? ", " : ",",
  };
}

function documentText(root: DocNode, style: Style, byteSource?: ByteSource): string {
  if (root.synthetic && root.name === "$root") {
    return nodeToJsonText(root, style, 0, byteSource);
  }
  return objectText([[root.name, nodeToJsonText(root, style, 1, byteSource)]], style, 0);
}

/** What JSON value does this single node, on its own, represent? */
function nodeToJsonText(node: DocNode, style: Style, level: number, byteSource?: ByteSource): string {
  if (byteSource && node.byteRange) {
    return byteSource.decoder.decode(byteSource.bytes.subarray(node.byteRange[0], node.byteRange[1]));
  }
  if (node.value !== null) {
    return formatPrimitive(node.value, node.jsonType);
  }
  if (node.jsonArray) {
    return arrayText(
      node.children.map((child) => nodeToJsonText(child, style, level + 1, byteSource)),
      style,
      level,
    );
  }
  if (node.children.length === 0) {
    // An object with no properties (rule 1 applied to `{}`). An empty JSON array as a property
    // value is indistinguishable from this at the tree level (it contributes zero sibling nodes
    // on import, see rule 2/3) — a known, accepted lossy edge of this mapping convention.
    return "{}";
  }
  const groups = groupByName(node.children);
  const entries: Array<[string, string]> = groups.map(([name, group]) => {
    const arrayRange = byteSource ? untouchedArrayRange(group) : null;
    const value = arrayRange
      ? byteSource!.decoder.decode(byteSource!.bytes.subarray(arrayRange[0], arrayRange[1]))
      : group.length === 1
        ? nodeToJsonText(group[0]!, style, level + 1, byteSource)
        : arrayText(
            group.map((g) => nodeToJsonText(g, style, level + 1, byteSource)),
            style,
            level + 1,
          );
    return [name, value];
  });
  return objectText(entries, style, level);
}

/**
 * The source span of an array property whose elements are, as a group, exactly what the file had:
 * all of its original elements (`count`), each still carrying its own byteRange (= untouched), in
 * the original order. Then the array text can be copied as a whole — keeping its layout, and a
 * one-element array an array, which the tree alone cannot tell from a plain value.
 */
function untouchedArrayRange(group: DocNode[]): [number, number] | null {
  const source = group[0]!.jsonArraySource;
  if (!source || group.length !== source.count) return null;
  let previousEnd = -1;
  for (const node of group) {
    if (node.jsonArraySource !== source || !node.byteRange || node.byteRange[0] < previousEnd) return null;
    previousEnd = node.byteRange[1];
  }
  return source.range;
}

/** Groups nodes by `name`, preserving first-occurrence order (JSON property order). */
function groupByName(nodes: DocNode[]): Array<[string, DocNode[]]> {
  const order: string[] = [];
  const map = new Map<string, DocNode[]>();
  for (const node of nodes) {
    let group = map.get(node.name);
    if (!group) {
      group = [];
      map.set(node.name, group);
      order.push(node.name);
    }
    group.push(node);
  }
  return order.map((name) => [name, map.get(name)!]);
}

function formatPrimitive(value: string, jsonType: JsonPrimitiveType | undefined): string {
  switch (jsonType) {
    case "number":
    case "boolean":
    case "null":
      // Numbers keep their original source text (e.g. "1.50") for a lossless round-trip;
      // booleans/null are already exactly "true"/"false"/"null".
      return value;
    case "string":
    default:
      return escapeJsonString(value);
  }
}

function escapeJsonString(value: string): string {
  let out = '"';
  for (const ch of value) {
    switch (ch) {
      case '"':
        out += '\\"';
        break;
      case "\\":
        out += "\\\\";
        break;
      case "\n":
        out += "\\n";
        break;
      case "\r":
        out += "\\r";
        break;
      case "\t":
        out += "\\t";
        break;
      case "\b":
        out += "\\b";
        break;
      case "\f":
        out += "\\f";
        break;
      default: {
        const code = ch.codePointAt(0)!;
        if (code < 0x20) {
          out += `\\u${code.toString(16).padStart(4, "0")}`;
        } else {
          out += ch;
        }
      }
    }
  }
  return out + '"';
}

function objectText(entries: Array<[string, string]>, style: Style, level: number): string {
  if (entries.length === 0) return "{}";
  const members = entries.map(([key, value]) => `${escapeJsonString(key)}${style.colon}${value}`);
  return containerText("{", "}", members, style, level);
}

function arrayText(items: string[], style: Style, level: number): string {
  if (items.length === 0) return "[]";
  return containerText("[", "]", items, style, level);
}

function containerText(open: string, close: string, members: string[], style: Style, level: number): string {
  if (style.indent === null) return `${open}${members.join(style.comma)}${close}`;
  const pad = style.indent.repeat(level + 1);
  const closePad = style.indent.repeat(level);
  const lines = members.map((member) => `${pad}${member}`);
  return `${open}${style.eol}${lines.join(`,${style.eol}`)}${style.eol}${closePad}${close}`;
}
