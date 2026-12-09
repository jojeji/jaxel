import { describe, expect, it } from "vitest";
import { parseJson } from "../src/format/json-import.js";
import { parseXml } from "../src/format/xml-import.js";
import { detectIndent } from "../src/format/detect-indent.js";
import { jsonFrameOf, serializeJson, serializeJsonMinimal } from "../src/format/json-export.js";
import { serializeXml, serializeXmlMinimal } from "../src/format/xml-export.js";
import { createDocument, type JaxelDocument } from "../src/model/document.js";
import { createNode, type DocNode } from "../src/model/node.js";
import { CommandBus } from "../src/commands/command-bus.js";
import { syncByteRangesAfterSave } from "../src/commands/byte-range.js";
import { createSetValueCommand } from "../src/commands/set-value.js";
import { createRenameCommand } from "../src/commands/rename.js";
import { createInsertNodeCommand } from "../src/commands/insert-node.js";
import { createRemoveNodeCommand } from "../src/commands/remove-node.js";
import { createMoveNodeCommand } from "../src/commands/move-node.js";
import { createFormatDocumentCommand } from "../src/commands/format-document.js";

/** A JSON file as the editor holds it: tree, bus, the text last read/written, its indentation. */
function open(source: string) {
  const { root } = parseJson(source);
  const doc: JaxelDocument = createDocument({ format: "json", root, detectedIndent: detectIndent(source) });
  const bus = new CommandBus(doc);
  const file = { source };
  /** What "Speichern" does (workspace.ts): serialize minimally, refresh offsets, move the baseline. */
  function save(fallbackIndent = "  "): string {
    const indent = file.source.trim() === "" ? fallbackIndent : doc.detectedIndent;
    const text = serializeJsonMinimal(file.source, { root: doc.root, indent });
    syncByteRangesAfterSave(doc.root, parseJson(text).root);
    bus.markSaved();
    file.source = text;
    return text;
  }
  return { root, doc, bus, file, save };
}

const child = (node: DocNode, name: string, i = 0): DocNode => node.children.filter((c) => c.name === name)[i]!;

describe("parseJson byteRange", () => {
  it("every node's span is its value text in UTF-8 bytes (emoji and umlauts before it)", () => {
    const source = '{"ä😀":"x","list":[ 1 ,"ö" ],"o":{"k":true}}';
    const { root } = parseJson(source);
    const bytes = new TextEncoder().encode(source);
    const text = (n: DocNode) => new TextDecoder().decode(bytes.subarray(n.byteRange![0], n.byteRange![1]));
    expect(text(root)).toBe(source);
    expect(text(child(root, "ä😀"))).toBe('"x"');
    expect(text(child(root, "list", 0))).toBe("1");
    expect(text(child(root, "list", 1))).toBe('"ö"');
    expect(text(child(root, "o"))).toBe('{"k":true}');
    expect(text(child(child(root, "o"), "k"))).toBe("true");
  });

  it("a single-key root is the value after its key", () => {
    const { root } = parseJson('  {"a": [1, 2]}\n');
    expect(root.synthetic).toBe(true);
    const src = '  {"a": [1, 2]}\n';
    expect(new TextDecoder().decode(new TextEncoder().encode(src).subarray(...root.byteRange!))).toBe("[1, 2]");
  });
});

describe("serializeJsonMinimal — unchanged", () => {
  const samples: Record<string, string> = {
    "odd layout": '{\n  "a":1,\n    "b" :   [1, 2,3],\n"c":{"d":null}\n}\n',
    inline: '{"a": [1, 2, 3], "b": {"c": "d"}}',
    crlf: '{\r\n  "a": 1,\r\n  "b": [\r\n    2\r\n  ]\r\n}\r\n',
    unicode: '{\n  "ä": "😀 ü",\n  "e": "\\u00e4\\n"\n}',
    "no final newline": '{"a":1,"b":2}',
    "big numbers": '{"n": 12345678901234567890.50, "m": 1E+3}',
    "bare primitive": "  42  \n",
    "top-level array": "[1,\n 2 ,  3]\n",
    "single key": '{ "only" : { "x" : 1 } }\n',
    "empty array property": '{"a": 1, "b": []}\n',
    tabs: '{\n\t"a": {\n\t\t"b": 1\n\t}\n}\n',
  };
  it.each(Object.entries(samples))("saves %s byte-identically", (_, source) => {
    const { doc } = open(source);
    expect(serializeJsonMinimal(source, { root: doc.root, indent: doc.detectedIndent })).toBe(source);
  });
});

describe("serializeJsonMinimal — edits in an indented file", () => {
  const source = '{\n  "name": "x",\n  "tags": [1, 2, 3],\n  "nested": {\n    "a":   1,\n    "b": [10, 20]\n  }\n}\n';

  it("changing a value rewrites only the path to it; inline arrays and the final newline survive", () => {
    const f = open(source);
    const nested = child(f.root, "nested");
    f.bus.execute(createSetValueCommand(child(nested, "a"), "2", "number", [f.root, nested]));
    expect(f.save()).toBe('{\n  "name": "x",\n  "tags": [1, 2, 3],\n  "nested": {\n    "a": 2,\n    "b": [10, 20]\n  }\n}\n');
  });

  it("changing a root-level value leaves everything else untouched, even nested odd layout", () => {
    const f = open(source);
    f.bus.execute(createSetValueCommand(child(f.root, "name"), "y", "string", [f.root]));
    const out = f.save();
    expect(out).toContain('"name": "y"');
    expect(out).toContain('  "tags": [1, 2, 3],');
    expect(out).toContain('    "a":   1,');
    expect(out).toContain('"b": [10, 20]');
  });

  it("insert, remove and rename", () => {
    const f = open('{\n  "a": 1,\n  "b": [\n    "x",\n    "y"\n  ]\n}\n');
    f.bus.execute(createInsertNodeCommand(f.root, 1, createNode({ name: "n", value: "true", jsonType: "boolean" }), [f.root].slice(0, 0)));
    expect(f.save()).toBe('{\n  "a": 1,\n  "n": true,\n  "b": [\n    "x",\n    "y"\n  ]\n}\n');
    f.bus.execute(createInsertNodeCommand(f.root, f.root.children.length, createNode({ name: "b", value: "z", jsonType: "string" }), []));
    expect(f.save()).toContain('"b": [\n    "x",\n    "y",\n    "z"\n  ]');
    f.bus.execute(createRemoveNodeCommand(f.root, 0, []));
    f.bus.execute(createRenameCommand(child(f.root, "n"), "m", [f.root]));
    expect(f.save()).toBe('{\n  "m": true,\n  "b": [\n    "x",\n    "y",\n    "z"\n  ]\n}\n');
  });

  it("a one-element array property stays an array while untouched; edited array elements rewrite just that array", () => {
    const f = open('{\n  "one": ["x"],\n  "many": [1, 2, 3],\n  "k": 1\n}\n');
    f.bus.execute(createSetValueCommand(child(f.root, "k"), "2", "number", [f.root]));
    expect(f.save()).toBe('{\n  "one": ["x"],\n  "many": [1, 2, 3],\n  "k": 2\n}\n');
    f.bus.execute(createSetValueCommand(child(f.root, "many", 1), "20", "number", [f.root]));
    expect(f.save()).toBe('{\n  "one": ["x"],\n  "many": [\n    1,\n    20,\n    3\n  ],\n  "k": 2\n}\n');
    f.bus.execute(createRemoveNodeCommand(f.root, 1, [])); // many[0]
    expect(JSON.parse(f.save()).many).toEqual([20, 3]);
  });

  it("move an element inside an array", () => {
    const f = open('{\n  "a": [\n    1,\n    2,\n    3\n  ],\n  "k": "v"\n}\n');
    f.bus.execute(createMoveNodeCommand(f.root, 0, [], f.root, 2, []));
    expect(f.save()).toBe('{\n  "a": [\n    2,\n    3,\n    1\n  ],\n  "k": "v"\n}\n');
  });

  it("move a node from an array into an object", () => {
    const f = open('{"o": {"x": 1}, "a": [5, 6]}'.replace(/^/, ""));
    // compact file here; move a[0] under "o"
    const o = child(f.root, "o");
    f.bus.execute(createMoveNodeCommand(f.root, 1, [], o, 1, [f.root]));
    const out = f.save();
    expect(JSON.parse(out)).toEqual({ o: { x: 1, a: 5 }, a: 6 });
  });

  it("a top-level array root", () => {
    const f = open("[\n  1,\n  [2, 3],\n  {\"k\": 1}\n]\n");
    f.bus.execute(createSetValueCommand(f.root.children[2]!.children[0]!, "9", "number", [f.root, f.root.children[2]!]));
    expect(f.save()).toBe("[\n  1,\n  [2, 3],\n  {\n    \"k\": 9\n  }\n]\n");
  });

  it("single-key root keeps its wrapper and final newline", () => {
    const f = open('{\n  "person": {\n    "name": "A",\n    "age": 3\n  }\n}\n');
    f.bus.execute(createSetValueCommand(child(f.root, "name"), "B", "string", [f.root]));
    expect(f.save()).toBe('{\n  "person": {\n    "name": "B",\n    "age": 3\n  }\n}\n');
  });

  it("uses the file's own indentation (tabs, 4 spaces), not a setting", () => {
    const f = open('{\n\t"a": {\n\t\t"b": 1\n\t},\n\t"c": 2\n}');
    f.bus.execute(createSetValueCommand(child(f.root, "c"), "3", "number", [f.root]));
    expect(f.save("      ")).toBe('{\n\t"a": {\n\t\t"b": 1\n\t},\n\t"c": 3\n}');
  });
});

describe("serializeJsonMinimal — minified files stay compact", () => {
  it("one changed value, still one line, rest verbatim", () => {
    const source = '{"a":1,"list":[1,2,3],"o":{"k":"v"}}';
    const f = open(source);
    expect(f.doc.detectedIndent).toBeNull();
    f.bus.execute(createSetValueCommand(child(f.root, "a"), "2", "number", [f.root]));
    expect(f.save("    ")).toBe('{"a":2,"list":[1,2,3],"o":{"k":"v"}}');
  });

  it("inserted nodes are compact too; the file's spacing after : and , is kept", () => {
    const f = open('{"a": 1, "b": [1, 2]}');
    f.bus.execute(createInsertNodeCommand(f.root, 1, createNode({ name: "c", children: [createNode({ name: "d", value: "x", jsonType: "string" })] }), []));
    const out = f.save("\t");
    expect(out).toBe('{"a": 1, "c": {"d": "x"}, "b": [1, 2]}');
    expect(out).not.toMatch(/[\n\t]/);
  });

  it("a minified single line with trailing newline keeps it", () => {
    const f = open('{"a":1,"b":2}\n');
    f.bus.execute(createSetValueCommand(child(f.root, "b"), "7", "number", [f.root]));
    expect(f.save()).toBe('{"a":1,"b":7}\n');
  });
});

describe("serializeJsonMinimal — encodings, line endings, several saves", () => {
  it("CRLF: rewritten parts get CRLF too, unchanged parts keep theirs", () => {
    const f = open('{\r\n  "a": 1,\r\n  "b": {\r\n    "c": 2\r\n  }\r\n}\r\n');
    f.bus.execute(createSetValueCommand(child(child(f.root, "b"), "c"), "3", "number", [f.root, child(f.root, "b")]));
    const out = f.save();
    expect(out).toBe('{\r\n  "a": 1,\r\n  "b": {\r\n    "c": 3\r\n  }\r\n}\r\n');
    expect(out.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("emoji and umlauts before the edit do not shift later spans; many cycles in a row", () => {
    const f = open('{\n  "a": "😀😀ä€",\n  "b": "ü",\n  "c": [1, 2],\n  "d": "tail 😀"\n}\n');
    const expected: Record<string, unknown> = { a: "😀😀ä€", b: "ü", c: [1, 2], d: "tail 😀" };
    for (let i = 0; i < 6; i++) {
      const value = "ñ".repeat(i + 1) + "😀";
      f.bus.execute(createSetValueCommand(child(f.root, "b"), value, "string", [f.root]));
      expected.b = value;
      const out = f.save();
      expect(JSON.parse(out)).toEqual(expected);
      expect(out).toContain('"c": [1, 2]');
      f.bus.execute(createSetValueCommand(child(f.root, "a"), `x${i}`, "string", [f.root]));
      expected.a = `x${i}`;
      expect(JSON.parse(f.save())).toEqual(expected);
    }
  });

  it("an untouched second save after an edit is byte-identical to the first", () => {
    const f = open('{"a":1,\n"b":[1, 2]}');
    f.bus.execute(createSetValueCommand(child(f.root, "a"), "5", "number", [f.root]));
    const first = f.save();
    expect(f.save()).toBe(first);
  });

  it("undo after a save re-serializes correctly instead of copying stale spans", () => {
    const f = open('{\n  "a": 1,\n  "b": 22\n}\n');
    f.bus.execute(createSetValueCommand(child(f.root, "a"), "1000000", "number", [f.root]));
    f.save();
    f.bus.undo();
    expect(f.save()).toBe('{\n  "a": 1,\n  "b": 22\n}\n');
  });

  it("a new document (no source) is written with the given indentation", () => {
    const root = createNode({ name: "$root", synthetic: true, children: [createNode({ name: "k", value: "v", jsonType: "string" })] });
    expect(serializeJsonMinimal("", { root, indent: "\t" })).toBe('{\n\t"k": "v"\n}');
  });
});

describe("Format document command", () => {
  const messy = '{"a":1,"list":[1, 2],\n"o":{"k":"v"}}\n';

  it("makes the next save write the whole file in the given indentation, like serializeJson", () => {
    const f = open(messy);
    f.bus.execute(createFormatDocumentCommand(f.doc, "  "));
    expect(f.bus.isDirty()).toBe(true);
    const out = serializeJsonMinimal(f.file.source, { root: f.doc.root, indent: f.doc.detectedIndent });
    expect(out).toBe(serializeJson({ root: f.doc.root, indent: "  ", frame: jsonFrameOf(messy) }));
    expect(out).toBe('{\n  "a": 1,\n  "list": [\n    1,\n    2\n  ],\n  "o": {\n    "k": "v"\n  }\n}\n');
  });

  it("is one undo step that restores the layout and the clean state", () => {
    const f = open(messy);
    f.bus.execute(createFormatDocumentCommand(f.doc, "\t"));
    f.bus.undo();
    expect(f.bus.isDirty()).toBe(false);
    expect(f.doc.detectedIndent).toBe(detectIndent(messy));
    expect(serializeJsonMinimal(f.file.source, { root: f.doc.root, indent: f.doc.detectedIndent })).toBe(messy);
    f.bus.redo();
    expect(serializeJsonMinimal(f.file.source, { root: f.doc.root, indent: f.doc.detectedIndent })).toContain('\t"a": 1');
  });

  it("works for XML: rebuilds everything like serializeXml", () => {
    const source = '<?xml version="1.0"?>\n<r><a>1</a>\n<!-- c --><b x="1"><c/></b></r>\n';
    const { root, ...framing } = parseXml(source);
    const doc = createDocument({ format: "xml", root, detectedIndent: null, ...framing });
    const bus = new CommandBus(doc);
    bus.execute(createFormatDocumentCommand(doc, "  "));
    const out = serializeXmlMinimal(source, { root, indent: doc.detectedIndent!, ...framing });
    expect(out).toBe(serializeXml({ root, indent: "  ", ...framing }));
    expect(out).toContain("\n  <a>1</a>\n");
    bus.undo();
    expect(serializeXmlMinimal(source, { root, indent: "  ", ...framing })).toBe(source);
  });

  it("after a save in between, undo falls back to a safe rebuild (no stale spans)", () => {
    const f = open(messy);
    f.bus.execute(createFormatDocumentCommand(f.doc, "  "));
    f.save();
    f.bus.undo();
    const out = f.save();
    expect(JSON.parse(out)).toEqual(JSON.parse(messy));
  });
});
