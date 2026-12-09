import { describe, expect, it } from "vitest";
import {
  createFormatDocumentCommand,
  createInsertNodeCommand,
  createNode,
  createSetValueCommand,
  pathSegmentsOf,
  type DocNode,
  type PathSegment,
} from "@jaxel/core";
import type { HostFileContent, HostFileStat } from "../host.js";
import { formatOfExtension, NotXmlOrJsonError, sourceTextOf, Workspace, type WorkspaceHost, type WorkspaceSnapshot } from "./workspace.js";

/** Second adapter at the workspace's host seam: files live in a Map, writes bump the mtime. */
class InMemoryHost implements WorkspaceHost {
  readonly files = new Map<string, string>();
  readonly writes: string[] = [];
  /** Files that carry a byte order mark (as the Rust side reports it). */
  readonly boms = new Set<string>();
  /** Encoding a file was last written in, and the one it reports when read. */
  readonly encodings = new Map<string, string>();
  /** While set, writes wait for it — a slow disk, to edit in the middle of a save. */
  writeGate?: Promise<void>;
  private clock = 1000;

  constructor(files: Record<string, string> = {}) {
    for (const [path, text] of Object.entries(files)) this.files.set(path, text);
  }

  async readTextFile(path: string): Promise<HostFileContent> {
    const content = this.files.get(path);
    if (content === undefined) throw new Error(`no such file: ${path}`);
    const encoding = this.encodings.get(path) ?? "UTF-8";
    return { content, encoding, bom: this.boms.has(path), mtimeMs: this.clock, size: content.length };
  }

  async writeTextFile(path: string, content: string, encoding: string, bom?: boolean): Promise<HostFileStat> {
    await this.writeGate;
    this.files.set(path, content);
    this.encodings.set(path, encoding);
    if (bom) this.boms.add(path);
    else this.boms.delete(path);
    this.writes.push(path);
    this.clock += 1;
    return { mtimeMs: this.clock, size: content.length };
  }

  async log(): Promise<void> {}
}

// Already in Jaxel's own indentation: a changed node and its ancestors are re-serialized (best
// effort, docs/entscheidungen.md #1), so only then is the expected file text exact.
const CATALOG = `<?xml version="1.0" encoding="UTF-8"?>
<catalog>
  <person id="P-1">
    <name>Anna</name>
  </person>
  <person id="P-2">
    <name>Ben</name>
  </person>
  <person id="P-3"><name>Cleo</name></person>
</catalog>
`;

async function openCatalog(files: Record<string, string> = { "/c.xml": CATALOG }) {
  const host = new InMemoryHost(files);
  const workspace = new Workspace(host);
  await workspace.openFile(Object.keys(files)[0]!);
  return { host, workspace };
}

function active(workspace: Workspace) {
  const { tab, doc } = Workspace.active(workspace.getSnapshot());
  return { tab: tab!, doc: doc! };
}

function nameNode(workspace: Workspace, personIndex: number): { node: DocNode; ancestors: DocNode[] } {
  const root = active(workspace).doc.document.root;
  const person = root.children[personIndex]!;
  return { node: person.children[0]!, ancestors: [root, person] };
}

function setName(workspace: Workspace, personIndex: number, value: string): void {
  const { node, ancestors } = nameNode(workspace, personIndex);
  active(workspace).doc.commandBus.execute(createSetValueCommand(node, value, undefined, ancestors));
}

describe("Öffnen und Tabs", () => {
  it("öffnet eine Datei als aktiven Vollansicht-Tab", async () => {
    const { workspace } = await openCatalog();
    const snapshot = workspace.getSnapshot();
    expect(snapshot.tabs.map((t) => t.key)).toEqual(["/c.xml"]);
    expect(active(workspace).doc.document.root.name).toBe("catalog");
  });

  it("lädt eine schon offene Datei nicht doppelt, sondern aktiviert sie", async () => {
    const { workspace } = await openCatalog({ "/a.xml": "<a/>", "/b.xml": "<b/>" });
    await workspace.openFile("/b.xml");
    const docBefore = workspace.getSnapshot().docs[0];
    await workspace.openFile("/a.xml");
    expect(workspace.getSnapshot().docs).toHaveLength(2);
    expect(workspace.getSnapshot().docs[0]).toBe(docBefore);
    expect(active(workspace).tab.key).toBe("/a.xml");
  });

  it("stellt den Vollansicht-Tab wieder her, wenn nur noch ein Fokus-Tab offen war", async () => {
    const { workspace } = await openCatalog();
    const root = active(workspace).doc.document.root;
    workspace.openFocusTab("/c.xml", root.children[0]!.id, "person", [root.id]);
    workspace.closeTab("/c.xml");
    expect(workspace.getSnapshot().tabs.map((t) => t.focusNodeId)).toEqual([root.children[0]!.id]);

    await workspace.openFile("/c.xml");
    expect(workspace.getSnapshot().tabs.map((t) => t.key)).toEqual([`/c.xml#${root.children[0]!.id}`, "/c.xml"]);
  });

  it("aktiviert beim Schließen den rechten Nachbarn, am Ende den linken", async () => {
    const { workspace } = await openCatalog({ "/a.xml": "<a/>", "/b.xml": "<b/>", "/c.xml": "<c/>" });
    await workspace.openFile("/b.xml");
    await workspace.openFile("/c.xml");
    workspace.activate("/b.xml");
    workspace.closeTab("/b.xml");
    expect(active(workspace).tab.key).toBe("/c.xml");
    workspace.closeTab("/c.xml");
    expect(active(workspace).tab.key).toBe("/a.xml");
    workspace.closeTab("/a.xml");
    expect(workspace.getSnapshot().activeKey).toBeNull();
  });

  it("entlädt ein Dokument erst mit seinem letzten Tab und hört dann auf seine Commands nicht mehr", async () => {
    const { workspace } = await openCatalog();
    const { doc } = active(workspace);
    const root = doc.document.root;
    workspace.openFocusTab("/c.xml", root.children[0]!.id, "person", [root.id]);
    workspace.closeTab("/c.xml");
    expect(workspace.getSnapshot().docs).toHaveLength(1);

    workspace.closeTab(`/c.xml#${root.children[0]!.id}`);
    expect(workspace.getSnapshot().docs).toHaveLength(0);
    const revision = workspace.getSnapshot().revision;
    doc.commandBus.execute(createSetValueCommand(root.children[0]!.children[0]!, "x", undefined, [root]));
    expect(workspace.getSnapshot().revision).toBe(revision);
  });

  it("verschiebt Tabs mit begrenztem Zielindex", async () => {
    const { workspace } = await openCatalog({ "/a.xml": "<a/>", "/b.xml": "<b/>", "/c.xml": "<c/>" });
    await workspace.openFile("/b.xml");
    await workspace.openFile("/c.xml");
    workspace.reorderTabs("/a.xml", 99);
    expect(workspace.getSnapshot().tabs.map((t) => t.key)).toEqual(["/b.xml", "/c.xml", "/a.xml"]);
  });

  it("verschmilzt einen Fokus-Tab mit der Vollansicht, wenn er auf die Wurzel zurückspringt", async () => {
    const { workspace } = await openCatalog();
    const root = active(workspace).doc.document.root;
    workspace.openFocusTab("/c.xml", root.children[0]!.id, "person", [root.id]);
    const focusKey = active(workspace).tab.key;

    workspace.retargetFocusTab(focusKey, null, null, []);
    expect(workspace.getSnapshot().tabs.map((t) => t.key)).toEqual(["/c.xml"]);
    expect(active(workspace).tab.key).toBe("/c.xml");
  });

  it("nummeriert neue Dokumente fortlaufend, mit sprachneutralem Platzhalterpfad", () => {
    const workspace = new Workspace(new InMemoryHost());
    workspace.newDocument("xml");
    workspace.newDocument("json");
    expect(workspace.getSnapshot().docs.map((d) => [d.filePath, d.untitledNumber, d.format, d.isUntitled])).toEqual([
      ["untitled-1", 1, "xml", true],
      ["untitled-2", 2, "json", true],
    ]);
  });
});

describe("Schließen planen", () => {
  it("meldet ein geändertes Dokument, wenn Vollansicht und Fokus-Tab zusammen schließen", async () => {
    const { workspace } = await openCatalog();
    const root = active(workspace).doc.document.root;
    workspace.openFocusTab("/c.xml", root.children[0]!.id, "person", [root.id]);
    setName(workspace, 0, "Anne");

    const plan = workspace.planClose(workspace.getSnapshot().tabs.map((t) => t.key));
    expect(plan.dirty.map((d) => d.filePath)).toEqual(["/c.xml"]);
  });

  it("meldet nichts, solange ein anderer Tab das Dokument offen hält", async () => {
    const { workspace } = await openCatalog();
    const root = active(workspace).doc.document.root;
    workspace.openFocusTab("/c.xml", root.children[0]!.id, "person", [root.id]);
    setName(workspace, 0, "Anne");

    expect(workspace.planClose([`/c.xml#${root.children[0]!.id}`]).dirty).toEqual([]);
    expect(workspace.planClose(["/c.xml"]).dirty).toEqual([]);
  });

  it("meldet alle geänderten Dokumente einer Tab-Menge auf einmal, unveränderte nicht", async () => {
    const { workspace } = await openCatalog({ "/c.xml": CATALOG, "/d.xml": "<d><x/></d>", "/e.xml": "<e/>" });
    setName(workspace, 0, "Anne");
    await workspace.openFile("/d.xml");
    const d = active(workspace).doc;
    d.commandBus.execute(createSetValueCommand(d.document.root.children[0]!, "1", undefined, [d.document.root]));
    await workspace.openFile("/e.xml");

    const plan = workspace.planClose(["/c.xml", "/d.xml", "/e.xml"]);
    expect(plan.dirty.map((doc) => doc.filePath)).toEqual(["/c.xml", "/d.xml"]);
  });

  it("schließt mehrere Tabs auf einmal", async () => {
    const { workspace } = await openCatalog({ "/a.xml": "<a/>", "/b.xml": "<b/>", "/c.xml": "<c/>" });
    await workspace.openFile("/b.xml");
    await workspace.openFile("/c.xml");
    workspace.closeTabs(["/a.xml", "/c.xml"]);
    expect(workspace.getSnapshot().tabs.map((t) => t.key)).toEqual(["/b.xml"]);
    expect(workspace.getSnapshot().docs.map((d) => d.filePath)).toEqual(["/b.xml"]);
  });
});

describe("Stabile Tab-Identität", () => {
  it("behält die id eines Tabs, wenn Speichern unter seinen Schlüssel ändert", async () => {
    const host = new InMemoryHost();
    const workspace = new Workspace(host);
    workspace.newDocument("xml");
    const id = active(workspace).tab.id;
    await workspace.saveFileAs("untitled-1", "/x.xml");
    expect(active(workspace).tab.key).toBe("/x.xml");
    expect(active(workspace).tab.id).toBe(id);
  });

  it("behält die ids aller Tabs eines Dokuments beim Neuladen und Konvertieren", async () => {
    const { workspace } = await openCatalog();
    const root = active(workspace).doc.document.root;
    workspace.openFocusTab("/c.xml", root.children[1]!.id, "person", [root.id]);
    const ids = workspace.getSnapshot().tabs.map((t) => t.id);

    await workspace.reloadFile("/c.xml", null, []);
    expect(workspace.getSnapshot().tabs.map((t) => t.id)).toEqual(ids);
    await workspace.convertSaveAs("/c.xml", "/c.json", "json", null, []);
    expect(workspace.getSnapshot().tabs.map((t) => t.id)).toEqual(ids);
  });

  it("vergibt beim Umfokussieren eine neue id, weil der Tab danach etwas anderes zeigt", async () => {
    const { workspace } = await openCatalog();
    const root = active(workspace).doc.document.root;
    workspace.openFocusTab("/c.xml", root.children[1]!.id, "person", [root.id]);
    const before = active(workspace).tab;
    workspace.retargetFocusTab(before.key, root.children[0]!.id, "person", [root.id]);
    expect(active(workspace).tab.id).not.toBe(before.id);
  });

  it("vergibt jede id nur einmal", async () => {
    const { workspace } = await openCatalog({ "/a.xml": "<a><b/></a>", "/c.xml": "<c/>" });
    const root = active(workspace).doc.document.root;
    workspace.openFocusTab("/a.xml", root.children[0]!.id, "b", [root.id]);
    await workspace.openFile("/c.xml");
    const ids = workspace.getSnapshot().tabs.map((t) => t.id);
    expect(new Set(ids).size).toBe(3);
  });
});

describe("Dirty und Speichern", () => {
  it("leitet Dirty aus dem Undo-Stapel ab, Undo bis zur Baseline macht wieder sauber", async () => {
    const { workspace } = await openCatalog();
    setName(workspace, 0, "Anne");
    expect(active(workspace).doc.isDirty).toBe(true);
    active(workspace).doc.commandBus.undo();
    expect(active(workspace).doc.isDirty).toBe(false);
  });

  it("jeder Command erzeugt einen neuen Snapshot mit höherer Revision", async () => {
    const { workspace } = await openCatalog();
    const seen: WorkspaceSnapshot[] = [];
    workspace.subscribe(() => seen.push(workspace.getSnapshot()));
    setName(workspace, 0, "Anne");
    expect(seen).toHaveLength(1);
    expect(seen[0]!.revision).toBeGreaterThan(0);
  });

  it("speichert minimal-invasiv und bleibt über mehrere Speichervorgänge korrekt", async () => {
    // Regression für „Byte-Offsets nach dem Speichern auffrischen“: die zweite Speicherung
    // nach einer längenverändernden ersten darf keine veralteten Offsets benutzen — P-3 bleibt
    // unberührt und wird über seinen Bytebereich kopiert (daher bewusst nicht eingerückt).
    const { host, workspace } = await openCatalog();
    setName(workspace, 0, "Annabella");
    await workspace.saveFile();
    expect(active(workspace).doc.isDirty).toBe(false);
    setName(workspace, 1, "Benedikt");
    await workspace.saveFile();

    expect(host.files.get("/c.xml")).toBe(
      CATALOG.replace("<name>Anna</name>", "<name>Annabella</name>").replace("<name>Ben</name>", "<name>Benedikt</name>"),
    );
    expect(active(workspace).doc.lastKnownMtimeMs).toBe(1002);
  });

  it("schreibt nach Speichern, Undo und erneutem Speichern den ursprünglichen Wert", async () => {
    // Regression für „Save-Epoche“.
    const { host, workspace } = await openCatalog();
    setName(workspace, 0, "Annabella");
    await workspace.saveFile();
    active(workspace).doc.commandBus.undo();
    await workspace.saveFile();
    expect(host.files.get("/c.xml")).toBe(CATALOG);
  });

  it("zieht beim Speichern unter alle Tabs des Dokuments auf den neuen Pfad um", async () => {
    const { host, workspace } = await openCatalog();
    const root = active(workspace).doc.document.root;
    workspace.openFocusTab("/c.xml", root.children[1]!.id, "person", [root.id]);

    await workspace.saveFileAs("/c.xml", "/neu.xml");

    expect(host.files.get("/neu.xml")).toBe(CATALOG);
    expect(workspace.getSnapshot().tabs.map((t) => t.key)).toEqual(["/neu.xml", `/neu.xml#${root.children[1]!.id}`]);
    expect(active(workspace).tab.key).toBe(`/neu.xml#${root.children[1]!.id}`);
    expect(workspace.getSnapshot().docs[0]!.filePath).toBe("/neu.xml");
  });

  it("macht aus einem unbenannten Dokument beim Speichern unter ein gewöhnliches", async () => {
    const host = new InMemoryHost();
    const workspace = new Workspace(host);
    workspace.newDocument("json");
    await workspace.saveFileAs("untitled-1", "/x.json");
    expect(active(workspace).doc.isUntitled).toBe(false);
    expect(host.files.get("/x.json")).toBe("{}");
  });

  it("übernimmt eine Speicherung des Hosts als neue Baseline (VS-Code-Modus)", async () => {
    const { host, workspace } = await openCatalog();
    setName(workspace, 0, "Annabella");
    const written = CATALOG.replace("<name>Anna</name>", "<name>Annabella</name>");

    workspace.acknowledgeSaved("/c.xml", written, { mtimeMs: 5000, size: written.length });

    const { doc } = active(workspace);
    expect(doc.isDirty).toBe(false);
    expect(doc.sourceText).toBe(written);
    expect(doc.lastKnownMtimeMs).toBe(5000);
    // Die nächste eigene Speicherung arbeitet gegen den vom Host geschriebenen Text.
    setName(workspace, 1, "Benedikt");
    await workspace.saveFile();
    expect(host.files.get("/c.xml")).toBe(written.replace("<name>Ben</name>", "<name>Benedikt</name>"));
  });

  // An edit made while the write was still running was marked saved without being on disk, and
  // the next save wrote the old value again (its byteRange came from the text written before).
  it("bleibt geändert, wenn während des Schreibens bearbeitet wurde, und speichert die Änderung beim nächsten Mal", async () => {
    const { host, workspace } = await openCatalog();
    setName(workspace, 0, "Annabella");
    let release!: () => void;
    host.writeGate = new Promise((resolve) => (release = resolve));
    const saving = workspace.saveFile();
    setName(workspace, 1, "B-EDIT");
    release();
    await saving;
    host.writeGate = undefined;

    expect(active(workspace).doc.isDirty).toBe(true);
    await workspace.saveFile();
    expect(host.files.get("/c.xml")).toBe(
      CATALOG.replace("<name>Anna</name>", "<name>Annabella</name>").replace("<name>Ben</name>", "<name>B-EDIT</name>"),
    );
    expect(active(workspace).doc.isDirty).toBe(false);
  });

  it("übernimmt eine Host-Speicherung eines älteren Stands nicht als Baseline (VS-Code-Modus)", async () => {
    const { host, workspace } = await openCatalog();
    setName(workspace, 0, "Annabella");
    const revisionAtSave = active(workspace).doc.document.revision;
    const written = CATALOG.replace("<name>Anna</name>", "<name>Annabella</name>");
    setName(workspace, 1, "B-EDIT");

    workspace.acknowledgeSaved("/c.xml", written, { mtimeMs: 5000, size: written.length }, revisionAtSave);

    expect(active(workspace).doc.isDirty).toBe(true);
    expect(active(workspace).doc.lastKnownMtimeMs).toBe(5000);
    await workspace.saveFile();
    expect(host.files.get("/c.xml")).toBe(written.replace("<name>Ben</name>", "<name>B-EDIT</name>"));
  });
});

describe("Ein Dokument pro Pfad", () => {
  it("schließt beim Speichern unter das offene Dokument, dessen Datei überschrieben wird", async () => {
    const { host, workspace } = await openCatalog({ "/a.xml": "<a/>", "/b.xml": "<b/>" });
    const a = active(workspace).doc;
    const root = a.document.root;
    workspace.openFocusTab("/a.xml", root.id, "a", []); // auch Fokus-Tabs des alten Dokuments
    await workspace.openFile("/b.xml");

    await workspace.saveFileAs("/b.xml", "/a.xml");

    const snapshot = workspace.getSnapshot();
    expect(snapshot.docs.map((d) => d.document.root.name)).toEqual(["b"]);
    expect(snapshot.tabs.map((t) => t.key)).toEqual(["/a.xml"]);
    expect(active(workspace).doc.document.root.name).toBe("b");
    expect(host.files.get("/a.xml")).toBe("<b/>");
    // Das alte Dokument hört nicht mehr mit.
    const revision = snapshot.revision;
    a.commandBus.execute(createSetValueCommand(root, "x", undefined, []));
    expect(workspace.getSnapshot().revision).toBe(revision);
  });

  it("schließt beim Konvertieren das offene Dokument am Zielpfad", async () => {
    const { workspace } = await openCatalog({ "/a.json": '{"a": 1}', "/b.xml": "<b/>" });
    await workspace.openFile("/b.xml");

    await workspace.convertSaveAs("/b.xml", "/a.json", "json", null, []);

    const snapshot = workspace.getSnapshot();
    expect(snapshot.docs).toHaveLength(1);
    expect(snapshot.tabs.map((t) => t.key)).toEqual(["/a.json"]);
    expect(active(workspace).doc.format).toBe("json");
  });
});

describe("Kodierung", () => {
  it("schreibt einen beim Lesen gefundenen BOM beim Speichern und Speichern unter wieder", async () => {
    const host = new InMemoryHost({ "/b.xml": "<b/>" });
    host.boms.add("/b.xml");
    const workspace = new Workspace(host);
    await workspace.openFile("/b.xml");
    expect(active(workspace).doc.bom).toBe(true);

    await workspace.saveFile();
    expect(host.boms.has("/b.xml")).toBe(true);
    await workspace.saveFileAs("/b.xml", "/c.xml");
    expect(host.boms.has("/c.xml")).toBe(true);
  });

  it("schreibt beim Konvertieren nach JSON immer UTF-8, auch aus einer Latin-1-Quelle", async () => {
    const host = new InMemoryHost({ "/l.xml": '<?xml version="1.0" encoding="ISO-8859-1"?><r><a>ä</a></r>' });
    host.encodings.set("/l.xml", "windows-1252");
    const workspace = new Workspace(host);
    await workspace.openFile("/l.xml");

    await workspace.convertSaveAs("/l.xml", "/l.json", "json", null, []);

    expect(host.encodings.get("/l.json")).toBe("UTF-8");
    expect(active(workspace).doc.encoding).toBe("UTF-8");
  });

  it("deklariert UTF-16 beim Konvertieren nach XML als „UTF-16“ (mit BOM), nicht als UTF-16LE", async () => {
    const host = new InMemoryHost({ "/w.json": '{"a": 1, "b": 2}' });
    host.encodings.set("/w.json", "UTF-16LE");
    host.boms.add("/w.json");
    const workspace = new Workspace(host);
    await workspace.openFile("/w.json");

    await workspace.convertSaveAs("/w.json", "/w.xml", "xml", null, []);

    expect(host.encodings.get("/w.xml")).toBe("UTF-16LE");
    expect(host.boms.has("/w.xml")).toBe(true);
    expect(host.files.get("/w.xml")).toMatch(/^<\?xml version="1\.0" encoding="UTF-16"\?>/);
  });

  it("schreibt ohne BOM, wenn die Datei keinen hatte", async () => {
    const { host, workspace } = await openCatalog();
    await workspace.saveFile();
    expect(host.boms.has("/c.xml")).toBe(false);
  });
});

describe("Neu laden und Konvertieren", () => {
  function segmentsOf(workspace: Workspace, node: DocNode): PathSegment[] {
    return pathSegmentsOf(active(workspace).doc.document.root, node)!;
  }

  it("löst Auswahl und Fokus-Tab nach dem Neuladen über den Pfad auf", async () => {
    const { host, workspace } = await openCatalog();
    const root = active(workspace).doc.document.root;
    const secondName = root.children[1]!.children[0]!;
    workspace.openFocusTab("/c.xml", root.children[1]!.id, "person", [root.id]);
    host.files.set("/c.xml", CATALOG.replace("Ben", "Benno"));

    const view = await workspace.reloadFile("/c.xml", segmentsOf(workspace, secondName), []);

    const newRoot = active(workspace).doc.document.root;
    expect(newRoot).not.toBe(root);
    expect(view!.selectedId).toBe(newRoot.children[1]!.children[0]!.id);
    expect(active(workspace).tab.focusNodeId).toBe(newRoot.children[1]!.id);
    expect(active(workspace).doc.commandBus.canUndo()).toBe(false);
  });

  it("fällt für einen verschwundenen Fokus-Knoten auf den nächsten Vorfahren zurück und entfernt Duplikate", async () => {
    const { host, workspace } = await openCatalog();
    const root = active(workspace).doc.document.root;
    workspace.openFocusTab("/c.xml", root.children[1]!.children[0]!.id, "name", [root.id, root.children[1]!.id]);
    workspace.openFocusTab("/c.xml", root.children[1]!.id, "person", [root.id]);
    host.files.set("/c.xml", '<catalog><person id="P-1"/><person id="P-2"/></catalog>');

    await workspace.reloadFile("/c.xml", null, []);

    const newRoot = active(workspace).doc.document.root;
    expect(workspace.getSnapshot().tabs.map((t) => t.focusNodeId)).toEqual([null, newRoot.children[1]!.id]);
  });

  it("lässt beim Neuladen alles unverändert, wenn canCommit ablehnt", async () => {
    const { host, workspace } = await openCatalog();
    const before = workspace.getSnapshot();
    host.files.set("/c.xml", "<andere/>");
    expect(await workspace.reloadFile("/c.xml", null, [], () => false)).toBeNull();
    expect(workspace.getSnapshot()).toBe(before);
  });

  it("konvertiert beim Speichern unter in das andere Format", async () => {
    const { host, workspace } = await openCatalog();
    await workspace.convertSaveAs("/c.xml", "/c.json", "json", null, []);
    const { doc, tab } = active(workspace);
    expect(tab.key).toBe("/c.json");
    expect(doc.format).toBe("json");
    expect(JSON.parse(host.files.get("/c.json")!)).toHaveProperty("catalog");
  });

  it("schreibt bei einer unmöglichen Konvertierung keine Datei", async () => {
    const { host, workspace } = await openCatalog({ "/d.json": '{"a b": 1}' });
    await expect(workspace.convertSaveAs("/d.json", "/d.xml", "xml", null, [])).rejects.toThrow();
    expect(host.writes).toEqual([]);
    expect(active(workspace).doc.format).toBe("json");
  });

  it("merkt sich eine beobachtete Dateiversion ohne Inhalt zu ändern", async () => {
    const { workspace } = await openCatalog();
    const root = active(workspace).doc.document.root;
    workspace.acknowledgeExternalChange("/c.xml", 7777, 12);
    expect(active(workspace).doc.lastKnownMtimeMs).toBe(7777);
    expect(active(workspace).doc.document.root).toBe(root);
  });

});

describe("Neu aus Zwischenablage", () => {
  it("erkennt XML am Inhalt und öffnet ein unbenanntes, ungespeichertes Dokument", () => {
    const workspace = new Workspace(new InMemoryHost());
    expect(workspace.newDocumentFromClipboard('  <?xml version="1.0"?>\n<r><a>1</a></r>')).toBe("xml");
    const { doc } = active(workspace);
    expect(doc.isUntitled).toBe(true);
    expect(doc.format).toBe("xml");
    expect(doc.document.root.name).toBe("r");
    expect(doc.isDirty).toBe(true);
  });

  it("erkennt JSON (Objekt und Array)", () => {
    const workspace = new Workspace(new InMemoryHost());
    expect(workspace.newDocumentFromClipboard('{"a": 1, "b": 2}')).toBe("json");
    expect(workspace.newDocumentFromClipboard("[1, 2]")).toBe("json");
    expect(workspace.getSnapshot().docs).toHaveLength(2);
  });

  it("bleibt nach Bearbeiten und Rückgängig ungespeichert, erst Speichern macht es sauber", async () => {
    const host = new InMemoryHost();
    const workspace = new Workspace(host);
    workspace.newDocumentFromClipboard('{"a": "x", "b": 2}');
    const { doc } = active(workspace);
    const a = doc.document.root.children[0]!;
    doc.commandBus.execute(createSetValueCommand(a, "y", "string", [doc.document.root]));
    doc.commandBus.undo();
    expect(active(workspace).doc.isDirty).toBe(true);
    await workspace.saveFileAs(doc.filePath, "/neu.json");
    expect(active(workspace).doc.isDirty).toBe(false);
    expect(JSON.parse(host.files.get("/neu.json")!)).toEqual({ a: "x", b: 2 });
  });

  it("lehnt Text ab, der weder XML noch JSON ist, und öffnet nichts", () => {
    const workspace = new Workspace(new InMemoryHost());
    expect(() => workspace.newDocumentFromClipboard("Hallo Welt")).toThrow(NotXmlOrJsonError);
    expect(() => workspace.newDocumentFromClipboard("   ")).toThrow(NotXmlOrJsonError);
    expect(() => workspace.newDocumentFromClipboard("<r><a></r>")).toThrow();
    expect(workspace.getSnapshot().docs).toHaveLength(0);
  });

  it("ein Dokument aus übergebenem Text (Base64-Vorschau) ist ebenfalls ungespeichert", () => {
    const workspace = new Workspace(new InMemoryHost());
    workspace.newDocument("xml", "<r>dekodiert</r>");
    expect(active(workspace).doc.isDirty).toBe(true);
  });

  it("ein leeres neues Dokument startet weiterhin sauber", () => {
    const workspace = new Workspace(new InMemoryHost());
    workspace.newDocument("xml");
    expect(active(workspace).doc.isDirty).toBe(false);
  });
});

describe("Text der Quelltextansicht", () => {
  it("zeigt den ungespeicherten Stand, unveränderte Teile wörtlich wie in der Datei", async () => {
    const { workspace } = await openCatalog();
    setName(workspace, 1, "Benedikt");
    const text = sourceTextOf(active(workspace).doc, null);
    expect(text).toBe(CATALOG.replace("<name>Ben</name>", "<name>Benedikt</name>"));
  });

  it("zeigt in einem Fokus-Tab nur den fokussierten Teilbaum", async () => {
    const { workspace } = await openCatalog();
    const person = active(workspace).doc.document.root.children[2]!;
    expect(sourceTextOf(active(workspace).doc, person)).toBe('<person id="P-3"><name>Cleo</name></person>');
  });
});


describe("JSONL (nur ansehen)", () => {
  const LOG = '{"c":"NETWORK","msg":"a"}\r\n\r\nkaputt\r\n{"c":"ACCESS","msg":"b"}';

  it("erkennt .jsonl und .ndjson in jeder Schreibweise, auch mit mehreren Punkten", () => {
    for (const path of ["/a/log.jsonl", "/a/log.NDJSON", "C:\\logs\\mongod.log.JsonL", "x.ndjson"]) {
      expect(formatOfExtension(path), path).toBe("jsonl");
    }
    expect(formatOfExtension("/a/b.json")).toBe("json");
    expect(formatOfExtension("/a/b.xml")).toBe("xml");
    expect(formatOfExtension("/a/log.txt")).toBeNull();
    expect(formatOfExtension("/a/log.jsonl.bak")).toBeNull();
  });

  it("öffnet eine .jsonl-Datei als JSONL-Dokument (ohne Baseline-Änderung, nie dirty)", async () => {
    const { workspace } = await openCatalog({ "/l.jsonl": LOG });
    expect(active(workspace).doc.format).toBe("jsonl");
    expect(active(workspace).doc.document.format).toBe("jsonl");
    expect(active(workspace).doc.document.root.children).toHaveLength(3);
    expect(active(workspace).doc.isDirty).toBe(false);
  });

  it("Speichern und Speichern unter schreiben nichts", async () => {
    const { host, workspace } = await openCatalog({ "/l.jsonl": LOG });
    await workspace.saveFile("/l.jsonl");
    await workspace.saveFileAs("/l.jsonl", "/kopie.jsonl");
    expect(host.writes).toEqual([]);
    expect(host.files.has("/kopie.jsonl")).toBe(false);
    expect(workspace.getSnapshot().tabs.map((t) => t.key)).toEqual(["/l.jsonl"]);
  });

  it("konvertiert nie (Speichern unter mit anderem Format)", async () => {
    const { host, workspace } = await openCatalog({ "/l.jsonl": LOG });
    await workspace.convertSaveAs("/l.jsonl", "/l.json", "json", null, []);
    expect(host.writes).toEqual([]);
    expect(active(workspace).doc.format).toBe("jsonl");
  });

  it("Quelltext ist der Dateitext unverändert (CRLF, Leerzeile, defekte Zeile)", async () => {
    const { workspace } = await openCatalog({ "/l.jsonl": LOG });
    expect(sourceTextOf(active(workspace).doc, null)).toBe(LOG);
  });

  it("lädt eine gewachsene Datei neu, bleibt JSONL und bleibt sauber", async () => {
    const { host, workspace } = await openCatalog({ "/l.jsonl": LOG });
    const first = active(workspace).doc.document.root.children[0]!;
    host.files.set("/l.jsonl", LOG + '\r\n{"c":"CONTROL","msg":"c"}\r\n');
    const view = await workspace.reloadFile("/l.jsonl", pathSegmentsOf(active(workspace).doc.document.root, first), []);
    const doc = active(workspace).doc;
    expect(doc.format).toBe("jsonl");
    expect(doc.document.root.children).toHaveLength(4);
    expect(doc.isDirty).toBe(false);
    expect(view!.selectedId).toBe(doc.document.root.children[0]!.id);
  });
});

describe("Format am Inhalt erkennen (JSONL als Ausweichweg)", () => {
  const MONGO = '{"t":{"$date":"2026-01-01"},"c":"NETWORK","msg":"a"}\n{"t":{"$date":"2026-01-02"},"c":"ACCESS","msg":"b"}\n';

  it("öffnet mongod.log als JSONL, meldet es, speichert nicht", async () => {
    const host = new InMemoryHost({ "/mongod.log": MONGO });
    const workspace = new Workspace(host);
    const result = await workspace.openFile("/mongod.log");
    expect(result.sniffedJsonl).toBe(true);
    const doc = active(workspace).doc;
    expect(doc.format).toBe("jsonl");
    expect(doc.document.root.children).toHaveLength(2);
    await workspace.saveFile("/mongod.log");
    expect(host.writes).toEqual([]);
  });

  it("echtes JSON und .jsonl melden nichts", async () => {
    const host = new InMemoryHost({ "/a.json": '{"a":1}', "/b.jsonl": MONGO, "/c.txt": "<x/>" });
    const workspace = new Workspace(host);
    expect((await workspace.openFile("/a.json")).sniffedJsonl).toBe(false);
    expect((await workspace.openFile("/b.jsonl")).sniffedJsonl).toBe(false);
    await workspace.openFile("/c.txt");
    expect(active(workspace).doc.format).toBe("xml");
  });

  it("Neuladen bleibt JSONL und erkennt Formatwechsel neu", async () => {
    const host = new InMemoryHost({ "/mongod.log": MONGO });
    const workspace = new Workspace(host);
    await workspace.openFile("/mongod.log");
    host.files.set("/mongod.log", MONGO + '{"c":"X"}\n');
    await workspace.reloadFile("/mongod.log", null, []);
    expect(active(workspace).doc.format).toBe("jsonl");
    expect(active(workspace).doc.document.root.children).toHaveLength(3);
    host.files.set("/mongod.log", '{"a":1}');
    await workspace.reloadFile("/mongod.log", null, []);
    expect(active(workspace).doc.format).toBe("json");
  });

  it("kaputtes JSON liefert die JSON-Fehlermeldung, nicht JSONL", async () => {
    const host = new InMemoryHost({ "/b.json": '{\n  "a": 1\n  "b": 2\n}\n' });
    const workspace = new Workspace(host);
    await expect(workspace.openFile("/b.json")).rejects.toThrow(/position/);
    expect(workspace.getSnapshot().docs).toHaveLength(0);
  });
});

describe("Einrückung (erkannt aus der Datei, sonst Einstellung)", () => {
  const FOUR = `<?xml version="1.0" encoding="UTF-8"?>
<catalog>
    <person id="P-1">
        <name>Anna</name>
        <age>3</age>
    </person>
    <person id="P-2">
        <name>Ben</name>
    </person>
</catalog>
`;
  const FLAT = "<catalog>\n<person>\n<name>Anna</name>\n</person>\n</catalog>\n";

  it("nutzt die erkannte Einrückung der Datei vor der Einstellung", async () => {
    const { workspace } = await openCatalog({ "/f.xml": FOUR });
    workspace.setDefaultIndent("\t");
    expect(active(workspace).doc.document.detectedIndent).toBe("    ");
    setName(workspace, 0, "Anne");
    await workspace.saveFile();
    expect(active(workspace).doc.sourceText).toBe(FOUR.replace("Anna", "Anne"));
  });

  it("nutzt ohne erkennbare Einrückung die Einstellung, auch wenn sie sich später ändert", async () => {
    const { workspace } = await openCatalog({ "/f.xml": FLAT });
    expect(active(workspace).doc.document.detectedIndent).toBeNull();
    workspace.setDefaultIndent("   ");
    setName(workspace, 0, "Anne");
    expect(sourceTextOf(active(workspace).doc, null, "   ")).toBe(
      "<catalog>\n   <person>\n      <name>Anne</name>\n   </person>\n</catalog>\n",
    );
    workspace.setDefaultIndent("\t");
    await workspace.saveFile();
    expect(active(workspace).doc.sourceText).toBe("<catalog>\n\t<person>\n\t\t<name>Anne</name>\n\t</person>\n</catalog>\n");
  });

  it("formatiert unveränderte Teile nie um", async () => {
    const { workspace } = await openCatalog({ "/f.xml": FLAT });
    workspace.setDefaultIndent("        ");
    await workspace.saveFile();
    expect(active(workspace).doc.sourceText).toBe(FLAT);
  });

  it("neues Dokument nutzt die Einstellung (XML und JSON)", async () => {
    const { workspace } = await openCatalog({ "/f.xml": FLAT });
    workspace.setDefaultIndent("   ");
    workspace.newDocument("json");
    const doc = active(workspace).doc;
    expect(doc.document.detectedIndent).toBeNull();
    const root = doc.document.root;
    const parent = createNode({ name: "a" });
    doc.commandBus.execute(createInsertNodeCommand(root, 0, parent, []));
    doc.commandBus.execute(createInsertNodeCommand(parent, 0, createNode({ name: "b", value: "1", jsonType: "number" }), [root]));
    expect(sourceTextOf(doc, null, "   ")).toBe('{\n   "a": {\n      "b": 1\n   }\n}');
  });

  it("Konvertierung schreibt mit der Einstellung, nicht mit der Einrückung der Quelle", async () => {
    const { host, workspace } = await openCatalog({ "/f.xml": FOUR });
    workspace.setDefaultIndent("   ");
    await workspace.convertSaveAs("/f.xml", "/f.json", "json", null, []);
    const text = host.files.get("/f.json")!;
    expect(text.split("\n")[1]).toMatch(/^ {3}\S/);
    expect(active(workspace).doc.document.detectedIndent).toBe("   ");
  });

  it("erkennt beim Neuladen nach einer externen Änderung neu", async () => {
    const { host, workspace } = await openCatalog({ "/f.xml": FOUR });
    expect(active(workspace).doc.document.detectedIndent).toBe("    ");
    host.files.set("/f.xml", FOUR.replace(/ {4}/g, "\t"));
    await workspace.reloadFile("/f.xml", null, []);
    expect(active(workspace).doc.document.detectedIndent).toBe("\t");
    host.files.set("/f.xml", "<catalog><person/></catalog>");
    await workspace.reloadFile("/f.xml", null, []);
    expect(active(workspace).doc.document.detectedIndent).toBeNull();
  });

  it("JSON: erkannte Einrückung bleibt beim Speichern erhalten", async () => {
    const src = '{\n    "a": {\n        "b": "x"\n    }\n}';
    const { workspace } = await openCatalog({ "/f.json": src });
    workspace.setDefaultIndent("\t");
    await workspace.saveFile();
    expect(active(workspace).doc.sourceText).toBe(src);
  });
});

describe("Format erhalten (Standard) und Pretty-Print", () => {
  const ODD_JSON = '{\r\n  "name":"Zoë 😀",\r\n  "tags": [1, 2,3],\r\n    "o" : {"k":   true}\r\n}\r\n';
  const ODD_XML = '<?xml version="1.0" encoding="UTF-8"?>\n<r>\n   <!-- c -->\n<a   x = "1">ä😀</a>\n\t<b/>\n</r>\n';

  function setJsonValue(workspace: Workspace, name: string, value: string, type: "string" | "number" = "string"): void {
    const { doc } = active(workspace);
    const root = doc.document.root;
    const node = root.children.find((c) => c.name === name)!;
    doc.commandBus.execute(createSetValueCommand(node, value, type, [root]));
  }

  it("Standard: unverändert gespeicherte Dateien bleiben byte-identisch (JSON, XML, mit BOM)", async () => {
    const host = new InMemoryHost({ "/a.json": ODD_JSON, "/a.xml": ODD_XML, "/b.json": ODD_JSON });
    host.boms.add("/b.json");
    const workspace = new Workspace(host);
    for (const path of ["/a.json", "/a.xml", "/b.json"]) {
      await workspace.openFile(path);
      await workspace.saveFile(path);
      expect(host.files.get(path), path).toBe(path === "/a.xml" ? ODD_XML : ODD_JSON);
    }
    expect(host.boms.has("/b.json")).toBe(true);
  });

  it("Standard: eine Wertänderung in JSON fasst nur den Pfad dorthin an; mehrere Speicherzyklen", async () => {
    const { host, workspace } = await openCatalog({ "/a.json": ODD_JSON });
    setJsonValue(workspace, "name", "Ünï 😀😀");
    await workspace.saveFile();
    expect(host.files.get("/a.json")).toBe(
      '{\r\n  "name": "Ünï 😀😀",\r\n  "tags": [1, 2,3],\r\n  "o": {"k":   true}\r\n}\r\n',
    );
    setJsonValue(workspace, "name", "x");
    await workspace.saveFile();
    expect(JSON.parse(host.files.get("/a.json")!)).toEqual({ name: "x", tags: [1, 2, 3], o: { k: true } });
    expect(host.files.get("/a.json")).toContain('"tags": [1, 2,3]');
    expect(active(workspace).doc.isDirty).toBe(false);
  });

  it("Standard: minifiziertes JSON bleibt mit einer Wertänderung einzeilig, auch bei anderer Einstellung", async () => {
    const { host, workspace } = await openCatalog({ "/m.json": '{"a":1,"b":{"c":[1,2]},"d":"x"}' });
    workspace.setDefaultIndent("\t");
    setJsonValue(workspace, "a", "2", "number");
    expect(sourceTextOf(active(workspace).doc, null, "\t")).toBe('{"a":2,"b":{"c":[1,2]},"d":"x"}');
    await workspace.saveFile();
    expect(host.files.get("/m.json")).toBe('{"a":2,"b":{"c":[1,2]},"d":"x"}');
    expect(active(workspace).doc.document.detectedIndent).toBeNull();
  });

  it("Pretty-Print an: Speichern ohne Änderung schreibt formatiert, auch wenn die Datei schon formatiert war", async () => {
    const host = new InMemoryHost({ "/a.json": ODD_JSON, "/a.xml": ODD_XML, "/f.json": '{\n    "a": 1\n}\n' });
    const workspace = new Workspace(host);
    workspace.setPrettyPrint(true);
    workspace.setDefaultIndent("  ");
    await workspace.openFile("/a.json");
    expect(active(workspace).doc.isDirty).toBe(false);
    expect(sourceTextOf(active(workspace).doc, null, "  ", true)).toBe(
      '{\r\n  "name": "Zoë 😀",\r\n  "tags": [\r\n    1,\r\n    2,\r\n    3\r\n  ],\r\n  "o": {\r\n    "k": true\r\n  }\r\n}\r\n',
    );
    await workspace.saveFile();
    expect(host.files.get("/a.json")).toBe(
      '{\r\n  "name": "Zoë 😀",\r\n  "tags": [\r\n    1,\r\n    2,\r\n    3\r\n  ],\r\n  "o": {\r\n    "k": true\r\n  }\r\n}\r\n',
    );
    expect(active(workspace).doc.isDirty).toBe(false);

    await workspace.openFile("/a.xml");
    await workspace.saveFile("/a.xml");
    expect(host.files.get("/a.xml")).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n<r>\n  <!-- c -->\n  <a x="1">ä😀</a>\n  <b/>\n</r>\n',
    );

    // Already formatted, but with another indentation: the setting wins.
    await workspace.openFile("/f.json");
    await workspace.saveFile("/f.json");
    expect(host.files.get("/f.json")).toBe('{\n  "a": 1\n}\n');
  });

  it("Pretty-Print aus: dieselbe Datei bleibt unangetastet, Quelltextansicht zeigt den Dateitext", async () => {
    const { host, workspace } = await openCatalog({ "/a.json": ODD_JSON });
    workspace.setPrettyPrint(true);
    workspace.setPrettyPrint(false);
    expect(sourceTextOf(active(workspace).doc, null, "  ", false)).toBe(ODD_JSON);
    await workspace.saveFile();
    expect(host.files.get("/a.json")).toBe(ODD_JSON);
  });

  it("Pretty-Print an: danach merkt sich das Dokument die Einrückung der geschriebenen Datei", async () => {
    const { workspace } = await openCatalog({ "/m.json": '{"a":1,"b":[1,2]}' });
    workspace.setPrettyPrint(true);
    workspace.setDefaultIndent("\t");
    await workspace.saveFile();
    expect(active(workspace).doc.document.detectedIndent).toBe("\t");
    workspace.setPrettyPrint(false);
    setJsonValue(workspace, "a", "5", "number");
    expect(sourceTextOf(active(workspace).doc, null, "  ", false)).toBe('{\n\t"a": 5,\n\t"b": [\n\t\t1,\n\t\t2\n\t]\n}');
  });

  it("Befehl „Dokument formatieren“: ein Undo-Schritt, dirty, danach schreibt Speichern die formatierte Fassung", async () => {
    const { host, workspace } = await openCatalog({ "/a.json": ODD_JSON });
    const { doc } = active(workspace);
    doc.commandBus.execute(createFormatDocumentCommand(doc.document, "\t"));
    expect(active(workspace).doc.isDirty).toBe(true);
    await workspace.saveFile();
    expect(host.files.get("/a.json")).toBe('{\r\n\t"name": "Zoë 😀",\r\n\t"tags": [\r\n\t\t1,\r\n\t\t2,\r\n\t\t3\r\n\t],\r\n\t"o": {\r\n\t\t"k": true\r\n\t}\r\n}\r\n');
    expect(active(workspace).doc.isDirty).toBe(false);
    expect(active(workspace).doc.document.detectedIndent).toBe("\t");
    // Undo after the save: dirty again (baseline moved), and the next save is still valid JSON.
    doc.commandBus.undo();
    expect(active(workspace).doc.isDirty).toBe(true);
    await workspace.saveFile();
    expect(JSON.parse(host.files.get("/a.json")!)).toEqual(JSON.parse(ODD_JSON));
  });

  it("Befehl formatiert XML und lässt sich vor dem Speichern rückgängig machen", async () => {
    const { host, workspace } = await openCatalog({ "/a.xml": ODD_XML });
    const { doc } = active(workspace);
    doc.commandBus.execute(createFormatDocumentCommand(doc.document, "    "));
    expect(sourceTextOf(active(workspace).doc, null, "  ")).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n<r>\n    <!-- c -->\n    <a x="1">ä😀</a>\n    <b/>\n</r>\n',
    );
    doc.commandBus.undo();
    expect(active(workspace).doc.isDirty).toBe(false);
    expect(sourceTextOf(active(workspace).doc, null, "  ")).toBe(ODD_XML);
    await workspace.saveFile();
    expect(host.files.get("/a.xml")).toBe(ODD_XML);
  });
});
