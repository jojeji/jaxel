import { describe, expect, it } from "vitest";
import { detectIndent } from "../src/format/detect-indent.js";
import { parseXml } from "../src/format/xml-import.js";
import { parseJson } from "../src/format/json-import.js";
import { serializeXmlMinimal } from "../src/format/xml-export.js";
import { serializeJson } from "../src/format/json-export.js";
import { createDocument, indentOf } from "../src/model/document.js";
import { CommandBus } from "../src/commands/command-bus.js";
import { createSetValueCommand } from "../src/commands/set-value.js";
import { createInsertNodeCommand } from "../src/commands/insert-node.js";
import { createNode } from "../src/model/node.js";

function xml(unit: string): string {
  return `<?xml version="1.0"?>\n<a>\n${unit}<b>\n${unit}${unit}<c>1</c>\n${unit}${unit}<d>2</d>\n${unit}</b>\n${unit}<e>3</e>\n</a>\n`;
}

function json(unit: string): string {
  return JSON.stringify({ a: { b: [1, 2], c: { d: 1 } }, e: "x" }, null, unit);
}

describe("detectIndent", () => {
  it.each([1, 2, 3, 4, 8])("erkennt %i Leerzeichen in XML und JSON", (n) => {
    const unit = " ".repeat(n);
    expect(detectIndent(xml(unit))).toBe(unit);
    expect(detectIndent(json(unit))).toBe(unit);
  });

  it("erkennt Tabulator in XML und JSON", () => {
    expect(detectIndent(xml("\t"))).toBe("\t");
    expect(detectIndent(json("\t"))).toBe("\t");
  });

  it("erkennt CRLF-Dateien", () => {
    expect(detectIndent(xml("    ").replace(/\n/g, "\r\n"))).toBe("    ");
  });

  it("gemischt: die Mehrheit gewinnt", () => {
    const mostlyTabs = "<a>\n\t<b>\n\t\t<c/>\n\t\t<d/>\n\t</b>\n    <e/>\n</a>";
    expect(detectIndent(mostlyTabs)).toBe("\t");
    const mostlySpaces = "<a>\n    <b>\n        <c/>\n        <d/>\n    </b>\n\t<e/>\n</a>";
    expect(detectIndent(mostlySpaces)).toBe("    ");
    const mostlyFour = "<a>\n    <b>\n        <c/>\n    </b>\n    <d/>\n  <e/>\n</a>";
    expect(detectIndent(mostlyFour)).toBe("    ");
  });

  it("minifiziert, einzeilig oder ohne eingerückte Zeilen: null", () => {
    expect(detectIndent('<a><b>1</b></a>')).toBeNull();
    expect(detectIndent('{"a":[1,2,3]}')).toBeNull();
    expect(detectIndent("<a>\n<b/>\n</a>\n")).toBeNull();
    expect(detectIndent("")).toBeNull();
  });

  it("ein mehrzeiliger Wert stört das Ergebnis nicht", () => {
    const text = `<a>
    <b>
        <note>erste Zeile
 zweite Zeile
   dritte Zeile</note>
        <c>1</c>
        <d>2</d>
    </b>
    <e>3</e>
</a>`;
    expect(detectIndent(text)).toBe("    ");
  });

  it("ein mehrzeiliger Kommentar/CDATA stört das Ergebnis nicht", () => {
    const text = `<a>
  <!--
     lang
       erklärt
  -->
  <b><![CDATA[
     x
  ]]></b>
  <c>
    <d/>
    <e/>
  </c>
</a>`;
    expect(detectIndent(text)).toBe("  ");
  });
});

describe("Serialisierung geänderter Knoten mit erkannter/gesetzter Einrückung", () => {
  const SRC = xml("    ");

  function editAndSave(source: string, indent: string): string {
    const parsed = parseXml(source);
    const doc = createDocument({ format: "xml", ...parsed, detectedIndent: detectIndent(source) });
    const bus = new CommandBus(doc);
    const c = doc.root.children[0]!.children[0]!;
    bus.execute(createSetValueCommand(c, "9", undefined, [doc.root, doc.root.children[0]!]));
    return serializeXmlMinimal(source, {
      root: doc.root,
      indent: indentOf(doc, indent),
      xmlDeclaration: parsed.xmlDeclaration,
      prolog: parsed.prolog,
      epilog: parsed.epilog,
    });
  }

  it("XML: erkannte 4 Leerzeichen gewinnen gegen die Einstellung, unveränderte Bytes bleiben", () => {
    const out = editAndSave(SRC, "\t");
    expect(out).toBe(SRC.replace("<c>1</c>", "<c>9</c>"));
  });

  it("XML: ohne erkannte Einrückung gilt die Einstellung für geänderte Knoten (3, Tab)", () => {
    const src = "<a>\n<b>\n<c>1</c>\n</b>\n<e>3</e>\n</a>";
    expect(detectIndent(src)).toBeNull();
    expect(editAndSave(src, "   ")).toBe("<a>\n   <b>\n      <c>9</c>\n   </b>\n   <e>3</e>\n</a>");
    expect(editAndSave(src, "\t")).toBe("<a>\n\t<b>\n\t\t<c>9</c>\n\t</b>\n\t<e>3</e>\n</a>");
  });

  it("XML: neuer Knoten wird mit erkannter Einrückung geschrieben", () => {
    const src = xml("\t");
    const parsed = parseXml(src);
    const doc = createDocument({ format: "xml", ...parsed, detectedIndent: detectIndent(src) });
    const bus = new CommandBus(doc);
    const a = doc.root;
    bus.execute(createInsertNodeCommand(a, a.children.length, createNode({ name: "n", value: "v" }), []));
    const out = serializeXmlMinimal(src, { root: doc.root, indent: indentOf(doc, "  "), epilog: parsed.epilog, xmlDeclaration: parsed.xmlDeclaration, prolog: parsed.prolog });
    expect(out).toContain("\t<e>3</e>\n\t<n>v</n>\n</a>");
  });

  it("JSON: 4 Leerzeichen und Tab", () => {
    const root = parseJson('{"a":{"b":1}}').root;
    expect(serializeJson({ root, indent: "    " })).toBe('{\n    "a": {\n        "b": 1\n    }\n}');
    expect(serializeJson({ root, indent: "\t" })).toBe('{\n\t"a": {\n\t\t"b": 1\n\t}\n}');
  });

  it("JSON: erkannte Einrückung round-trippt", () => {
    const src = json("    ");
    const root = parseJson(src).root;
    expect(serializeJson({ root, indent: indentOf({ detectedIndent: detectIndent(src) }, "\t") })).toBe(src);
  });

  it("createDocument: ohne erkannte Einrückung null, indentOf nimmt den Fallback", () => {
    const doc = createDocument({ format: "xml", root: createNode({ name: "a" }) });
    expect(doc.detectedIndent).toBeNull();
    expect(indentOf(doc, "\t")).toBe("\t");
    expect(indentOf(doc)).toBe("  ");
  });
});
