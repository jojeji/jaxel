import { describe, expect, it } from "vitest";
import { parseDocument } from "../src/format/document.js";
import { parseJsonl } from "../src/format/jsonl-import.js";
import { computePaths } from "../src/format/path.js";
import { sourceLineOf } from "../src/format/source-line.js";
import { serializeFragments } from "../src/format/fragments.js";
import { findAll } from "../src/search/search.js";
import { treeActionBlocker, planTreeAction, type TreeActionKind } from "../src/commands/tree-actions.js";
import { createReplaceAllCommand } from "../src/commands/replace-all.js";
import { isReadOnlyFormat } from "../src/model/document.js";
import type { DocNode } from "../src/model/node.js";
import type { BulkRow } from "../src/commands/bulk.js";

/** A realistic MongoDB 4.4+ structured log excerpt (one JSON object per line). */
const MONGO_LOG = [
  '{"t":{"$date":"2024-03-05T08:12:41.002+01:00"},"s":"I","c":"NETWORK","id":22943,"ctx":"listener","msg":"Connection accepted","attr":{"remote":"10.0.0.5:51234","connectionId":17,"connectionCount":3}}',
  '{"t":{"$date":"2024-03-05T08:12:41.310+01:00"},"s":"I","c":"ACCESS","id":20250,"ctx":"conn17","msg":"Authentication succeeded","attr":{"mechanism":"SCRAM-SHA-256","user":"app","db":"admin"}}',
  '{"t":{"$date":"2024-03-05T08:12:44.871+01:00"},"s":"W","c":"COMMAND","id":51803,"ctx":"conn17","msg":"Slow query","attr":{"ns":"shop.orders","durationMillis":1523,"planSummary":"COLLSCAN","docsExamined":120000}}',
  '{"t":{"$date":"2024-03-05T08:13:02.019+01:00"},"s":"E","c":"STORAGE","id":22435,"ctx":"initandlisten","msg":"WiredTiger error","attr":{"error":13,"message":"[1709622782:19][1:0x7f]: Permission denied"}}',
].join("\n");

const names = (nodes: DocNode[]) => nodes.map((n) => n.name);
const childValue = (node: DocNode, name: string) => node.children.find((c) => c.name === name)?.value;

describe("JSONL-Import", () => {
  it("bildet gültige Zeilen wie ein JSON-Array auf oberster Ebene ab", () => {
    const { root } = parseJsonl('{"a":1}\n{"a":2}\n{"a":3}\n');
    expect(root.name).toBe("$root");
    expect(root.synthetic).toBe(true);
    expect(root.jsonArray).toBe(true);
    expect(names(root.children)).toEqual(["$root", "$root", "$root"]);
    expect(root.children.map((r) => childValue(r, "a"))).toEqual(["1", "2", "3"]);
    expect(root.children.every((r) => r.invalidLine === undefined)).toBe(true);
  });

  it("entspricht dem JSON-Parser-Ergebnis für ein Array (Zahlentext bleibt erhalten)", () => {
    const { root } = parseJsonl('{"n":1.50,"big":12345678901234567890}\n');
    expect(childValue(root.children[0]!, "n")).toBe("1.50");
    expect(childValue(root.children[0]!, "big")).toBe("12345678901234567890");
  });

  it("nimmt auch Zeilen mit Array oder Primitiv als Datensatz", () => {
    const { root } = parseJsonl('[1,2]\n"text"\n42\n');
    expect(root.children).toHaveLength(3);
    expect(root.children[0]!.jsonArray).toBe(true);
    expect(root.children[1]!.value).toBe("text");
    expect(root.children[2]!.value).toBe("42");
  });

  it("ignoriert Leerzeilen und reine Whitespace-Zeilen", () => {
    const { root } = parseJsonl('\n{"a":1}\n\n   \t \n{"a":2}\n\n');
    expect(root.children.map((r) => childValue(r, "a"))).toEqual(["1", "2"]);
  });

  it("liest CRLF, LF, BOM und fehlendes Newline am Ende", () => {
    for (const text of ['{"a":1}\r\n{"a":2}\r\n', '{"a":1}\n{"a":2}', '﻿{"a":1}\r\n{"a":2}']) {
      const { root } = parseJsonl(text);
      expect(root.children.map((r) => childValue(r, "a"))).toEqual(["1", "2"]);
      expect(root.children.every((r) => !r.invalidLine)).toBe(true);
    }
  });

  it("leere Datei: leeres Array, kein Fehler", () => {
    for (const text of ["", "\n", "﻿", "  \r\n \n"]) {
      const { root } = parseJsonl(text);
      expect(root.children).toEqual([]);
      expect(root.jsonArray).toBe(true);
    }
  });

  it("defekte Zeile in der Mitte: Reihenfolge bleibt, Fehlerknoten mit Rohtext, Zeilennummer und Meldung", () => {
    const { root } = parseJsonl('{"a":1}\n\n{"a": oops}\n{"a":3}\n');
    expect(root.children).toHaveLength(3);
    const bad = root.children[1]!;
    expect(bad.name).toBe("$root");
    expect(bad.value).toBe('{"a": oops}');
    expect(bad.children).toEqual([]);
    expect(bad.invalidLine?.line).toBe(3); // Leerzeile zählt mit
    expect(bad.invalidLine?.message).toMatch(/position/);
    expect(childValue(root.children[0]!, "a")).toBe("1");
    expect(childValue(root.children[2]!, "a")).toBe("3");
  });

  it("defekte Zeile: CRLF gehört nicht zum Rohtext; abgeschnittene letzte Zeile ist defekt", () => {
    const { root } = parseJsonl('{"a":1}\r\n{"a":\r\n');
    expect(root.children[1]!.value).toBe('{"a":');
    expect(root.children[1]!.invalidLine?.line).toBe(2);
  });

  it("nur defekte Zeilen: Datei lädt, jede Zeile ein Fehlerknoten", () => {
    const { root } = parseJsonl("nope\n{broken\n");
    expect(root.children.map((c) => c.invalidLine?.line)).toEqual([1, 2]);
    expect(root.children.map((c) => c.value)).toEqual(["nope", "{broken"]);
  });

  it("parseDocument('jsonl') nutzt denselben Importer", () => {
    const parsed = parseDocument("jsonl", '{"a":1}\n');
    expect(parsed.root.children).toHaveLength(1);
  });
});

describe("JSONL: MongoDB-Log", () => {
  const { root } = parseJsonl(MONGO_LOG + "\n");

  it("liefert einen Datensatz je Zeile mit verschachtelten Objekten", () => {
    expect(root.children).toHaveLength(4);
    const first = root.children[0]!;
    expect(childValue(first, "c")).toBe("NETWORK");
    expect(childValue(first, "id")).toBe("22943");
    const date = first.children.find((c) => c.name === "t")!.children[0]!;
    expect(date.name).toBe("$date");
    expect(date.value).toBe("2024-03-05T08:12:41.002+01:00");
  });

  it("Pfade lauten $root[n]...", () => {
    const record = root.children[2]!;
    const attr = record.children.find((c) => c.name === "attr")!;
    const duration = attr.children.find((c) => c.name === "durationMillis")!;
    const paths = computePaths(root, duration);
    expect(paths.indexed).toBe("$root[2].attr.durationMillis");
    expect(paths.static).toBe("$root.attr.durationMillis");
  });

  it("Suche findet Werte in Datensätzen", () => {
    const hits = findAll(root, { query: "COLLSCAN", scope: "value", caseSensitive: true, useRegex: false });
    expect(hits).toHaveLength(1);
    expect(computePaths(root, hits[0]!.node).indexed).toBe("$root[2].attr.planSummary");
    const errors = findAll(root, { query: "^E$", scope: "value", caseSensitive: true, useRegex: true });
    expect(errors).toHaveLength(1);
  });

  it("Datensatz lässt sich als JSON kopieren", () => {
    const text = serializeFragments("jsonl", [root.children[1]!], "  ");
    expect(text).toContain('"mechanism": "SCRAM-SHA-256"');
  });
});

describe("JSONL: Zeile des Quelltexts", () => {
  const text = `﻿${MONGO_LOG.split("\n")[0]}\r\n\r\n{"x":{"y":1}}\n   not json\n{"z":2}`;
  const line = (path: number[]) => sourceLineOf({ format: "jsonl", text, path });

  it("Wurzel und Datensätze zeigen auf die richtige 0-basierte Zeile (Leerzeilen mitgezählt)", () => {
    expect(line([])).toBe(0);
    expect(line([0])).toBe(0);
    expect(line([1])).toBe(2);
    expect(line([2])).toBe(3); // defekte Zeile
    expect(line([3])).toBe(4);
  });

  it("verschachtelte Knoten liegen in der Zeile ihres Datensatzes", () => {
    expect(line([1, 0, 0])).toBe(2);
    expect(line([3, 0])).toBe(4);
    expect(line([0, 4, 2])).toBe(0);
  });

  it("unbekannter Pfad fällt auf den nächsten Vorfahren zurück", () => {
    expect(line([3, 9])).toBe(4);
  });
});

describe("JSONL ist schreibgeschützt", () => {
  const { root } = parseJsonl('{"a":1}\n{"a":2}\n');
  const record = root.children[0]!;
  const rows: BulkRow[] = [{ node: record, ancestors: [root] }];
  const kinds: TreeActionKind[] = [
    "add-child", "add-sibling", "add-comment", "add-comment-child", "delete", "duplicate",
    "comment-out", "uncomment", "paste", "move", "set-value", "rename", "set-attribute", "rename-attribute",
  ];

  it("isReadOnlyFormat", () => {
    expect(isReadOnlyFormat("jsonl")).toBe(true);
    expect(isReadOnlyFormat("json")).toBe(false);
    expect(isReadOnlyFormat("xml")).toBe(false);
  });

  it.each(kinds)("Baumaktion %s ist blockiert", (kind) => {
    expect(treeActionBlocker(rows, kind, { format: "jsonl", indent: "  " })).toBe("read-only");
  });

  it("planTreeAction liefert keinen Command", () => {
    const result = planTreeAction(rows, { kind: "delete" }, { format: "jsonl", indent: "  " });
    expect(result).toEqual({ ok: false, blocker: "read-only" });
  });

  it("Alles ersetzen erzeugt keinen Command", () => {
    const result = createReplaceAllCommand(
      root, root, { query: "a", scope: "name", caseSensitive: true, useRegex: false }, "b", "jsonl",
    );
    expect(result.command).toBeNull();
  });

  it("JSON bleibt bearbeitbar", () => {
    expect(treeActionBlocker(rows, "delete", { format: "json", indent: "  " })).toBeNull();
  });
});
