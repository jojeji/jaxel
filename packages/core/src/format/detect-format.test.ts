import { describe, expect, it } from "vitest";
import { detectAndParseDocument } from "./detect-format.js";

const LOG = [
  '{"t":{"$date":"2026-01-01T00:00:00Z"},"s":"I","c":"NETWORK","msg":"a"}',
  '{"t":{"$date":"2026-01-01T00:00:01Z"},"s":"I","c":"NETWORK","msg":"b"}',
  '{"t":{"$date":"2026-01-01T00:00:02Z"},"s":"W","c":"CONTROL","msg":"c"}',
].join("\n");

describe("detectAndParseDocument", () => {
  it("gültiges JSON bleibt JSON (eingerückt, minifiziert, einzeiliges Objekt)", () => {
    for (const text of ['{\n  "a": 1,\n  "b": [1, 2]\n}\n', '{"a":1,"b":[1,2]}', '{"a":1}', "[1,2,3]"]) {
      for (const ext of ["json", null] as const) {
        const d = detectAndParseDocument(ext, text);
        expect(d.format, text).toBe("json");
        expect(d.sniffedJsonl).toBe(false);
      }
    }
  });

  it("Log-Inhalt ohne/mit fremder Endung und mit .json wird JSONL", () => {
    for (const ext of [null, "json"] as const) {
      const d = detectAndParseDocument(ext, LOG);
      expect(d.format).toBe("jsonl");
      expect(d.sniffedJsonl).toBe(true);
      expect(d.parsed.root.children).toHaveLength(3);
    }
  });

  it("Endung .jsonl bleibt JSONL ohne Erkennungs-Hinweis, .xml bleibt XML", () => {
    expect(detectAndParseDocument("jsonl", LOG).sniffedJsonl).toBe(false);
    expect(detectAndParseDocument("xml", "<a/>").format).toBe("xml");
  });

  it("halb geschriebene letzte Zeile (3 von 4 gültig = 75 %) fällt durch, 4 von 5 geht durch", () => {
    const rec = '{"a":1}';
    expect(() => detectAndParseDocument(null, [rec, rec, rec, '{"a":'].join("\n"))).toThrow();
    const d = detectAndParseDocument(null, [rec, rec, rec, rec, '{"a":'].join("\n"));
    expect(d.format).toBe("jsonl");
  });

  it("kaputtes eingerücktes JSON (fehlendes Komma) bleibt JSON-Fehler, nicht JSONL", () => {
    const broken = '{\n  "a": 1\n  "b": 2,\n  "c": {\n    "d": 3\n  }\n}\n';
    expect(() => detectAndParseDocument("json", broken)).toThrow();
    expect(() => detectAndParseDocument(null, broken)).toThrow();
  });

  it("nur eine gültige Zeile ist kein JSONL", () => {
    expect(() => detectAndParseDocument(null, '{"a":1}\nkaputt')).toThrow();
    expect(() => detectAndParseDocument(null, '{"a":')).toThrow();
  });

  it("XML ohne Endung/.txt wird XML, mit .json nicht", () => {
    expect(detectAndParseDocument(null, "  <a><b/></a>").format).toBe("xml");
    expect(detectAndParseDocument(null, "\uFEFF<a/>").format).toBe("xml");
    expect(() => detectAndParseDocument("json", "<a/>")).toThrow();
  });

  it("BOM vor JSONL (der Host entfernt ihn normalerweise schon)", () => {
    expect(detectAndParseDocument("json", "\uFEFF" + LOG).format).toBe("jsonl");
  });

  it("leere Datei ohne Endung wirft wie bisher (JSON-Fehler)", () => {
    expect(() => detectAndParseDocument(null, "")).toThrow();
  });
});
