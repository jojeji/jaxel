import type { JaxelDocument } from "../model/document.js";
import type { DocNode } from "../model/node.js";
import type { Command } from "./command.js";

function collect(node: DocNode, into: DocNode[]): DocNode[] {
  into.push(node);
  for (const child of node.children) collect(child, into);
  return into;
}

/**
 * "Dokument formatieren" (docs/entscheidungen.md "Format erhalten, Pretty-Print als Option und
 * Befehl"): one undo step that makes the next save write the WHOLE document in `indent`, whatever
 * layout the file had. No tree data changes and nothing is serialized here — it only
 * (1) invalidates the byteRange of every node, so minimal-invasive save has no verbatim span left
 * and rebuilds everything from the model, and (2) sets the document's indentation to `indent`,
 * which that rebuild writes in. The CommandBus captures and restores the byteRanges by the usual
 * save-epoch rule, `undo` puts the previous indentation back.
 *
 * Only meaningful for an editable document (JSONL is view-only and must not be offered this).
 */
export function createFormatDocumentCommand(doc: JaxelDocument, indent: string): Command {
  const previousIndent = doc.detectedIndent;
  return {
    label: "Format document",
    byteRangeChain: collect(doc.root, []),
    do: (target) => {
      target.detectedIndent = indent;
    },
    undo: (target) => {
      target.detectedIndent = previousIndent;
    },
  };
}
