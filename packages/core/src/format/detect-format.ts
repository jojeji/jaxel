/**
 * Format detection when a file is opened (docs/entscheidungen.md 2026-12-09 "Format am Inhalt
 * erkennen, JSONL als Ausweichweg"). React-free; the editor's workspace calls it for every open
 * and reload. Not used for "new from clipboard" nor for "save as" (those keep their own rules).
 *
 * Order: the extension decides `.xml` and `.jsonl`/`.ndjson`. Everything else (`.json`, `.txt`,
 * `.log`, no extension) goes by content: XML if the first non-blank character is `<` (not for
 * `.json`), otherwise JSON — and only when JSON fails, JSONL as a fallback. The JSON parse is the
 * normal path and its result is reused, so a successful JSON open never parses twice.
 */

import type { DocFormat } from "../model/document.js";
import { parseDocument, type ParsedDocument } from "./document.js";
import { parseJson } from "./json-import.js";
import { parseJsonlWithOffsets } from "./jsonl-import.js";

/** A JSONL guess needs at least this many valid (non-blank) lines ... */
export const JSONL_MIN_VALID_LINES = 2;
/** ... and at least this share of the non-blank lines valid. 80 % lets a log that is still
 * being written (half-written last line) or has a stray garbage line through, while indented
 * JSON with a missing comma (most lines are fragments like `"a": 1,`) stays a JSON error. */
export const JSONL_MIN_VALID_RATIO = 0.8;

export interface DetectedDocument {
  format: DocFormat;
  parsed: ParsedDocument;
  /** The file was opened as JSONL although its name does not say so (content fallback). */
  sniffedJsonl: boolean;
}

/**
 * Detects the format of `content` and parses it. `extensionFormat` is what the file name asks for
 * (null: none) — the caller owns the extension table (`formatOfExtension`). Throws the ORIGINAL
 * JSON/XML parse error when nothing fits (JSON error also when the JSONL guess was rejected).
 */
export function detectAndParseDocument(extensionFormat: DocFormat | null, content: string): DetectedDocument {
  if (extensionFormat === "xml" || extensionFormat === "jsonl") {
    return { format: extensionFormat, parsed: parseDocument(extensionFormat, content), sniffedJsonl: false };
  }
  if (extensionFormat === null && content.replace(/^﻿/, "").trimStart().startsWith("<")) {
    return { format: "xml", parsed: parseDocument("xml", content), sniffedJsonl: false };
  }
  try {
    return { format: "json", parsed: { root: parseJson(content).root }, sniffedJsonl: false };
  } catch (jsonError) {
    const jsonl = tryJsonl(content);
    if (jsonl) return { format: "jsonl", parsed: jsonl, sniffedJsonl: true };
    throw jsonError;
  }
}

function tryJsonl(content: string): ParsedDocument | null {
  const { root, invalid } = parseJsonlWithOffsets(content);
  const lines = root.children.length; // one child per non-blank line, valid or not
  const valid = lines - invalid.length;
  if (valid < JSONL_MIN_VALID_LINES || valid / lines < JSONL_MIN_VALID_RATIO) return null;
  return { root };
}
