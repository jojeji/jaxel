import { describe, expect, it } from "vitest";
import type { DocNode } from "../model/node.js";
import { parseXml } from "./xml-import.js";
import { parseJson } from "./json-import.js";
import { parseJsonl } from "./jsonl-import.js";
import { buildLineStarts, createTreeLineLookup, jsonlRecordLines, lineAtByteOffset } from "./line-index.js";

/** Lines of every node (depth-first, root first) as the tree view would ask for them. */
function linesOf(format: "xml" | "json" | "jsonl", text: string, root: DocNode): Array<[string, number | null]> {
  const lookup = createTreeLineLookup(format, text, root);
  const result: Array<[string, number | null]> = [];
  const walk = (node: DocNode, ancestors: DocNode[]): void => {
    result.push([node.name, lookup.lineOf({ node, ancestors })]);
    for (const child of node.children) walk(child, [...ancestors, node]);
  };
  walk(root, []);
  return result;
}

describe("buildLineStarts / lineAtByteOffset", () => {
  it("findet die Zeile per Binärsuche, an Zeilenanfang und -ende", () => {
    const starts = buildLineStarts("ab\ncd\n\nef");
    expect(Array.from(starts)).toEqual([0, 3, 6, 7]);
    expect([0, 1, 2, 3, 5, 6, 7, 8, 9].map((o) => lineAtByteOffset(starts, o))).toEqual([1, 1, 1, 2, 2, 3, 4, 4, 4]);
  });

  it("leerer Text hat eine Zeile", () => {
    expect(Array.from(buildLineStarts(""))).toEqual([0]);
    expect(lineAtByteOffset(buildLineStarts(""), 0)).toBe(1);
  });
});

describe("createTreeLineLookup", () => {
  it("XML: Zeile, in der der Knoten beginnt", () => {
    const text = '<a>\n  <b x="1">\n    <c/>\n  </b>\n  <!-- k -->\n</a>\n';
    expect(linesOf("xml", text, parseXml(text).root)).toEqual([
      ["a", 1],
      ["b", 2],
      ["c", 3],
      ["#comment", 5],
    ]);
  });

  it("XML mit CRLF zählt Zeilen am LF", () => {
    const text = "<a>\r\n  <b/>\r\n  <c/>\r\n</a>";
    expect(linesOf("xml", text, parseXml(text).root).map(([, line]) => line)).toEqual([1, 2, 3]);
  });

  it("XML: Mehrbyte-Zeichen vor dem Knoten verschieben die Zeile nicht (Bytes, nicht Zeichen)", () => {
    const text = "<a>\n  <b>äöü €</b>\n  <😀>x</😀>\n  <c/>\n</a>";
    const lines = linesOf("xml", text, parseXml(text).root);
    expect(lines.find(([name]) => name === "c")![1]).toBe(4);
    expect(lines.find(([name]) => name === "b")![1]).toBe(2);
  });

  it("XML mit BOM im Text: erste Zeile bleibt 1", () => {
    const text = "﻿<a>\n  <b/>\n</a>";
    const lines = linesOf("xml", text, parseXml(text.replace(/^﻿/, "")).root);
    expect(lines[0]![1]).toBe(1);
    // Mit BOM im Text selbst (Ranges ohne BOM geparst, Tabelle mit): höchstens in Zeile 1 verrutscht.
    expect(createTreeLineLookup("xml", text, parseXml(text.replace(/^﻿/, "")).root).lineCount).toBe(3);
  });

  it("JSON: Zeile des Werts; Wurzel hat die Zeile ihres Werts", () => {
    const text = '{\n  "a": 1,\n  "b": {\n    "c": [\n      true,\n      null\n    ]\n  }\n}\n';
    expect(linesOf("json", text, parseJson(text).root)).toEqual([
      ["$root", 1],
      ["a", 2],
      ["b", 3],
      ["c", 5],
      ["c", 6],
    ]);
  });

  it("JSON: ein Array-Eintrag zählt wie ein Property (Zeile des Werts)", () => {
    const text = '[\n  1,\n  {"x": 2}\n]';
    expect(linesOf("json", text, parseJson(text).root).map(([, line]) => line)).toEqual([1, 2, 3, 3]);
  });

  it("JSON minifiziert: alles in Zeile 1", () => {
    const text = '{"a":1,"b":[1,2]}';
    for (const [, line] of linesOf("json", text, parseJson(text).root)) expect(line).toBe(1);
  });

  it("Knoten ohne byteRange (neu/geändert) haben keine Nummer", () => {
    const text = "<a>\n  <b/>\n  <c/>\n</a>";
    const root = parseXml(text).root;
    root.byteRange = undefined;
    root.children[0]!.byteRange = undefined;
    expect(linesOf("xml", text, root).map(([, line]) => line)).toEqual([null, null, 3]);
  });

  it("JSONL: Dateizeile des Datensatzes inkl. Leerzeilen und defekter Zeilen; Wurzel leer", () => {
    const text = '{"a":1}\n\n{"b":{"c":2}}\nkaputt\n   \n{"d":3}\n';
    const root = parseJsonl(text).root;
    const lines = linesOf("jsonl", text, root);
    expect(lines[0]![1]).toBeNull(); // synthetische Wurzel
    const records = root.children.map((record) => createTreeLineLookup("jsonl", text, root).lineOf({ node: record, ancestors: [root] }));
    expect(records).toEqual([1, 3, 4, 6]);
    // Kinder eines Datensatzes liegen auf dessen Zeile (b -> c).
    const b = root.children[1]!.children[0]!;
    expect(createTreeLineLookup("jsonl", text, root).lineOf({ node: b.children[0]!, ancestors: [root, root.children[1]!, b] })).toBe(3);
  });

  it("JSONL mit CRLF und BOM", () => {
    const text = '﻿{"a":1}\r\n\r\n{"b":2}\r\n';
    const root = parseJsonl(text).root;
    const lookup = createTreeLineLookup("jsonl", text, root);
    expect(root.children.map((record) => lookup.lineOf({ node: record, ancestors: [root] }))).toEqual([1, 3]);
    expect(lookup.lineCount).toBe(3);
  });

  it("jsonlRecordLines stimmt mit den Datensätzen und Fehlerzeilen des Parsers überein", () => {
    const text = 'x\n{"a":1}\n\n   \n[1]\nnope\r\n';
    const root = parseJsonl(text).root;
    const lines = jsonlRecordLines(text);
    expect(lines).toHaveLength(root.children.length);
    // Fehlerzeilen tragen ihre Dateizeile selbst — Gegenprobe.
    root.children.forEach((record, i) => {
      if (record.invalidLine) expect(record.invalidLine.line).toBe(lines[i]);
    });
  });

  it("lineCount: abschließender Zeilenumbruch eröffnet keine weitere Zeile", () => {
    const root = parseXml("<a/>").root;
    expect(createTreeLineLookup("xml", "<a/>", root).lineCount).toBe(1);
    expect(createTreeLineLookup("xml", "<a/>\n", root).lineCount).toBe(1);
    expect(createTreeLineLookup("xml", "<a>\n</a>\n", root).lineCount).toBe(2);
  });
});
