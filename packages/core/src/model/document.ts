import type { DocNode } from "./node.js";

/** `jsonl`: JSON Lines / NDJSON (one JSON value per line) — view-only, see docs/entscheidungen.md
 * "Grilling: JSONL (MongoDB-Logs) nur ansehen". */
export type DocFormat = "xml" | "json" | "jsonl";

/** True for a format that is only viewed, never edited or saved (JSONL). The one place every
 * "may this document change?" rule asks. */
export function isReadOnlyFormat(format: DocFormat): boolean {
  return format === "jsonl";
}

/**
 * The verbatim text around an XML document's root element. None of it is representable as tree
 * nodes (a document has exactly one root, and `DocNode` has no type for DOCTYPE, comments or
 * processing instructions), so it is carried along as raw source and written back unchanged.
 *
 * Kept as one interface rather than three loose fields because they are always captured and
 * restored together — a save path that handles only some of them silently drops the rest, which
 * is exactly the bug this exists to fix.
 */
export interface XmlFraming {
  /** Raw `<?xml ...?>` declaration text, if the document had one. */
  xmlDeclaration?: string;
  /** Everything between the declaration and the root tag — DOCTYPE, comments, processing
   * instructions, and the whitespace around them. Undefined for a tree that never came from
   * parsed source; an empty string means "there genuinely was nothing here". */
  prolog?: string;
  /** Everything after the closing root tag, including the file's final newline. */
  epilog?: string;
}

export interface JaxelDocument extends XmlFraming {
  format: DocFormat;
  root: DocNode;
  /** e.g. "UTF-8", "ISO-8859-1". Preserved on save unless the user explicitly changes it. */
  encoding: string;
  /** Indentation detected in the source file ("\t" or n spaces), or null when it had none to
   * detect (minified, brand new, converted from nothing). Deliberately NOT resolved here: when
   * null, the user's setting applies at serialization time (`indentOf`), so the setting stays
   * the single source and a change of it reaches open documents. */
  detectedIndent: string | null;
  /** Bumped by the CommandBus on every executed/undone/redone command; drives React re-render. */
  revision: number;
}

/** Indentation when no setting is given — and the setting's own default (2 spaces). */
export const DEFAULT_INDENT = "  ";

/** The indentation to serialize `doc` with: what its file used, else `fallback` (the user's
 * setting). */
export function indentOf(doc: Pick<JaxelDocument, "detectedIndent">, fallback: string = DEFAULT_INDENT): string {
  return doc.detectedIndent ?? fallback;
}

export function createDocument(
  partial: {
    format: DocFormat;
    root: DocNode;
    encoding?: string;
    detectedIndent?: string | null;
  } & XmlFraming,
): JaxelDocument {
  return {
    format: partial.format,
    root: partial.root,
    encoding: partial.encoding ?? "UTF-8",
    detectedIndent: partial.detectedIndent ?? null,
    xmlDeclaration: partial.xmlDeclaration,
    prolog: partial.prolog,
    epilog: partial.epilog,
    revision: 0,
  };
}
