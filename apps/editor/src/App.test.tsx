import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { parseXml } from "@jaxel/core";
import { App } from "./App.js";
import { ErrorBoundary } from "./ErrorBoundary.js";
import { I18nProvider } from "./i18n/index.js";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn(), save: vi.fn() }));

/** Captures the App's onCloseRequested handler so tests can simulate a window close. */
const windowMock = vi.hoisted(() => ({
  closeHandlers: [] as Array<(event: { preventDefault: () => void }) => void>,
  destroy: vi.fn(),
  maximize: vi.fn(async () => {}),
  setFullscreen: vi.fn(async (_on: boolean) => {}),
  isFullscreen: vi.fn(async () => false),
}));
/** Captures event listeners (z. B. jaxel://pending-open-paths) zum Simulieren im Test. */
const eventMock = vi.hoisted(() => ({
  listeners: new Map<string, () => void>(),
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: async (name: string, handler: () => void) => {
    eventMock.listeners.set(name, handler);
    return () => {};
  },
}));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    onCloseRequested: async (handler: (event: { preventDefault: () => void }) => void) => {
      windowMock.closeHandlers.push(handler);
      return () => {};
    },
    destroy: windowMock.destroy,
    maximize: windowMock.maximize,
    setFullscreen: windowMock.setFullscreen,
    isFullscreen: windowMock.isFullscreen,
  }),
}));

const SAMPLE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<catalog>
  <person id="P-1">
    <name>Anna</name>
    <city>Berlin</city>
  </person>
  <person id="P-2">
    <name>Bert</name>
    <city>Hamburg</city>
  </person>
</catalog>`;

const SECOND_XML = `<?xml version="1.0" encoding="UTF-8"?>
<inventory>
  <item id="I-1">
    <label>Schraube</label>
  </item>
</inventory>`;

const EMPTY_XML = `<catalog><empty/><parent><child/></parent></catalog>`;

// btoa statt Buffer: dieser Test läuft im Browser (siehe vite.config.ts), und alle Payloads
// hier sind reines ASCII — für die ist btoa ein exakter Ersatz.
const B64_XML_PAYLOAD = `<hello>${"x".repeat(60)}</hello>`;
const B64_XML = btoa(B64_XML_PAYLOAD);
const B64_PDF = btoa(`%PDF-1.7\n${"y".repeat(60)}`);
const B64_ATTR_PAYLOAD = `Nur Text im Attribut: ${"z".repeat(50)}`;
const B64_ATTR = btoa(B64_ATTR_PAYLOAD);

const BLOB_XML = `<?xml version="1.0" encoding="UTF-8"?>
<vol>
  <textblob>${B64_XML}</textblob>
  <pdfblob>${B64_PDF}</pdfblob>
  <meta hash="${B64_ATTR}"></meta>
</vol>`;

const NAMESPACED_XML = `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:rsm" xmlns:ram="urn:ram">
  <ram:ExchangedDocument>
    <ram:ID>INV-1</ram:ID>
  </ram:ExchangedDocument>
</rsm:CrossIndustryInvoice>`;

const SAMPLE_JSON = `{
  "catalog": {
    "person": {
      "name": "Anna"
    }
  }
}`;

/** Eigenwilliges Layout: Inline-Array, Doppelpunkt ohne Leerzeichen, Tabulator-Einrückung. */
const ODD_LAYOUT_JSON = '{\n\t"name":"Anna",\n\t"tags": [1, 2,3]\n}\n';
const MINIFIED_JSON = '{"name":"Anna","tags":[1,2,3]}';

/** A key that cannot become an XML element name (leading digit + space) — the conversion must
 * refuse this document rather than silently renaming it. */
const UNCONVERTIBLE_JSON = `{
  "berichte": {
    "1. Quartal": "x"
  }
}`;

const COMMENTED_XML = `<?xml version="1.0" encoding="UTF-8"?>
<catalog>
  <!-- die erste Person -->
  <person id="P-1">
    <name>Anna</name>
  </person>
  <!-- <person id="P-9"><name>Zoe</name></person> -->
  <notiz>Vertrag A--B</notiz>
</catalog>`;

/** MongoDB-4.4+-Log: ein JSON-Objekt je Zeile; Zeile 3 ist defekt, Zeile 4 leer (CRLF wie unter Windows). */
const MONGO_JSONL = [
  '{"t":{"$date":"2024-03-05T08:12:41.002+01:00"},"s":"I","c":"NETWORK","id":22943,"ctx":"listener","msg":"Connection accepted","attr":{"remote":"10.0.0.5:51234"}}',
  '{"t":{"$date":"2024-03-05T08:12:41.310+01:00"},"s":"W","c":"COMMAND","id":51803,"ctx":"conn17","msg":"Slow query","attr":{"ns":"shop.orders","durationMillis":1523}}',
  '{"t":{"$date":"2024-03-05T08:12:44.871+01:00"},"s":"E","c":"STORAGE","id":22435,"msg":"abgeschnitten',
  "",
  '{"t":{"$date":"2024-03-05T08:13:02.019+01:00"},"s":"I","c":"CONTROL","id":23377,"ctx":"SignalHandler","msg":"Received signal"}',
].join("\r\n");

const CLEAN_JSONL = '{"c":"NETWORK","msg":"Connection accepted"}\n{"c":"ACCESS","msg":"Authentication succeeded"}\n';

const FILES: Record<string, string> = {
  "/fake/mongod.log.jsonl": MONGO_JSONL,
  "/fake/sauber.ndjson": CLEAN_JSONL,
  "/fake/GROSS.JSONL": CLEAN_JSONL,
  "/fake/mongod.log": CLEAN_JSONL,
  "/fake/sample.xml": SAMPLE_XML,
  "/fake/source.ext": SAMPLE_XML,
  "/fake/kommentare.xml": COMMENTED_XML,
  "/fake/second.xml": SECOND_XML,
  "/fake/empty.xml": EMPTY_XML,
  "/fake/blob.xml": BLOB_XML,
  "/fake/namespaced.xml": NAMESPACED_XML,
  "/fake/sample.json": SAMPLE_JSON,
  "/fake/berichte.json": UNCONVERTIBLE_JSON,
  "/fake/eigenwillig.json": ODD_LAYOUT_JSON,
  "/fake/minifiziert.json": MINIFIED_JSON,
};

const writeText = vi.fn().mockResolvedValue(undefined);
const readText = vi.fn().mockResolvedValue("");

beforeEach(() => {
  localStorage.setItem("jaxel.locale", "de");
  vi.mocked(invoke).mockReset();
  vi.mocked(open).mockReset();
  vi.mocked(save).mockReset();
  vi.mocked(invoke).mockImplementation(async (cmd: unknown, args?: unknown) => {
    if (cmd === "take_pending_open_paths") return [];
    if (cmd === "read_text_file") {
      const path = (args as { path?: string } | undefined)?.path ?? "/fake/sample.xml";
      return { content: FILES[path] ?? SAMPLE_XML, encoding: "UTF-8", mtimeMs: 1000, size: 100 };
    }
    if (cmd === "write_text_file") return { mtimeMs: 1000, size: 100 };
    if (cmd === "stat_file") return { mtimeMs: 1000, size: 100 };
    if (cmd === "portable_storage_warning") return null;
    if (cmd === "open_decoded_file") {
      const ext = (args as { extension?: string } | undefined)?.extension ?? "bin";
      return `/tmp/jaxel-decoded-1.${ext}`;
    }
    if (cmd === "open_log") return "/fake/logs/Jaxel.log";
    if (cmd === "log_frontend") return undefined;
    throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
  });
  vi.mocked(open).mockResolvedValue("/fake/sample.xml");
  eventMock.listeners.clear();
  windowMock.closeHandlers.length = 0;
  windowMock.destroy.mockClear();
  windowMock.maximize.mockClear();
  windowMock.setFullscreen.mockClear();
  windowMock.isFullscreen.mockReset();
  windowMock.isFullscreen.mockResolvedValue(false);
  writeText.mockClear();
  readText.mockClear();
  readText.mockResolvedValue("");
});

/**
 * @testing-library/user-event's `setup()` installs its OWN clipboard stub on
 * `navigator.clipboard` (via a getter, unconditionally — see its Clipboard.js), which runs
 * AFTER our beforeEach and would silently shadow a mock installed there. Call this AFTER
 * `openSampleFile()` (which calls `userEvent.setup()` internally) in any test that asserts
 * on clipboard reads/writes.
 */
function stubClipboard(): void {
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText, readText },
    writable: true,
    configurable: true,
  });
}

/** Opens a MenuBar dropdown ("Bearbeiten", "Hilfe", …) and clicks one of its entries — the
 * actions that moved from toolbar icon buttons into the classic menu bar. */
async function clickMenuItem(
  user: ReturnType<typeof userEvent.setup>,
  menu: string,
  item: string,
): Promise<void> {
  await user.click(screen.getByRole("menuitem", { name: menu }));
  await user.click(screen.getByRole("menuitem", { name: item }));
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  delete document.documentElement.dataset.theme; // App writes this directly on document.documentElement
});

function renderApp() {
  return render(
    <I18nProvider>
      <App />
    </I18nProvider>,
  );
}

async function openSampleFile(path = "/fake/sample.xml") {
  vi.mocked(open).mockResolvedValueOnce(path);
  const user = userEvent.setup();
  renderApp();
  const openButtons = screen.getAllByRole("button", { name: "Datei öffnen…" });
  await user.click(openButtons[0]!);
  await screen.findByText("catalog");
  return user;
}

/** Eingerückter Zeilenanfang einer Baumzeile in px (berechnet — der Einzug kommt aus CSS-Variablen). */
function indentPx(row: HTMLElement): number {
  return parseFloat(getComputedStyle(row).paddingLeft);
}

/** Breite von 1ch in der Schrift der Baumzeile. */
function chPx(row: HTMLElement): number {
  const probe = document.createElement("span");
  probe.style.cssText = "display:inline-block;width:1ch;position:absolute;visibility:hidden";
  row.appendChild(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width;
}

/** Value text now appears in both the tree row and the right-side editor when its node is
 * selected; these helpers explicitly target the tree representation. */
function queryTreeText(text: string): HTMLElement | null {
  return (
    Array.from(document.querySelectorAll<HTMLElement>(".tree-row__name, .tree-row__preview"))
      .find((element) => element.textContent === text) ?? null
  );
}

async function findTreeText(text: string): Promise<HTMLElement> {
  let element: HTMLElement | null = null;
  await waitFor(() => {
    element = queryTreeText(text);
    expect(element).not.toBeNull();
  });
  return element!;
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("Datei öffnen und Baumdarstellung", () => {
  it("öffnet eine Datei und zeigt den Baum an", async () => {
    await openSampleFile();
    expect(screen.getByText("catalog")).toBeInTheDocument();
    expect(screen.getAllByText("person")).toHaveLength(2);
  });

  it("erkennt XML-Inhalt auch bei einer .ext-Datei", async () => {
    await openSampleFile("/fake/source.ext");
    expect(screen.getByText("catalog")).toBeInTheDocument();
    expect(screen.getAllByText("person")).toHaveLength(2);
  });

  it("zeigt beim Klick invoke-Fehler als Banner statt stumm zu scheitern", async () => {
    vi.mocked(open).mockRejectedValueOnce(new Error("Dialog-Fehler"));
    const user = userEvent.setup();
    renderApp();
    const openButtons = screen.getAllByRole("button", { name: "Datei öffnen…" });
    await user.click(openButtons[0]!);
    expect(await screen.findByText("Dialog-Fehler")).toBeInTheDocument();
  });

  it("Startscreen: Klick auf einen 'Zuletzt geöffnet'-Eintrag oeffnet die Datei", async () => {
    localStorage.setItem("jaxel.recentFiles", JSON.stringify(["/fake/second.xml"]));
    const user = userEvent.setup();
    renderApp();
    expect(screen.getByText("Zuletzt geöffnet")).toBeInTheDocument();
    expect(screen.getByText("Tastenkürzel")).toBeInTheDocument();

    await user.click(screen.getByText("second.xml"));
    expect(await screen.findByText("inventory")).toBeInTheDocument();
  });

  it("merkt sich den letzten Ordner und startet den Dialog dort", async () => {
    const user = await openSampleFile();
    expect(localStorage.getItem("jaxel.lastDir")).toBe("/fake");
    expect(JSON.parse(localStorage.getItem("jaxel.recentFiles")!)).toEqual(["/fake/sample.xml"]);

    vi.mocked(open).mockResolvedValueOnce("/fake/second.xml");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    expect(vi.mocked(open).mock.calls.at(-1)![0]).toMatchObject({ defaultPath: "/fake" });
  });
});

describe("Auswahl, Auf-/Zuklappen per Klick und Attribute-Panel", () => {
  it("Zeilenklick klappt nur auf; zum Zuklappen dient der Pfeil", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!);
    // person P-1 ist jetzt aufgeklappt: Kinder sichtbar, Attribute-Panel zeigt die Auswahl.
    expect(await screen.findByText("Anna")).toBeInTheDocument();
    expect(screen.getByDisplayValue("P-1")).toBeInTheDocument();

    await user.click(screen.getAllByText("person")[0]!);
    expect(screen.getByText("Anna")).toBeInTheDocument();

    const row = screen.getAllByText("person", { selector: ".tree-row__name" })[0]!.closest(".tree-row")!;
    await user.click(row.querySelector(".tree-row__twisty")!);
    expect(screen.queryByText("Anna")).not.toBeInTheDocument();
  });

  it("zeigt den direkten Knotenwert im Panel, kopiert ihn und bündelt die Eingabe als einen Undo-Schritt", async () => {
    const user = await openSampleFile();
    stubClipboard();
    await user.click(screen.getAllByText("person")[0]!);
    await user.click(screen.getByText("Anna"));

    const value = screen.getByRole("textbox", { name: "Wert" });
    expect(value).toHaveValue("Anna");
    await user.click(screen.getByRole("button", { name: "Wert kopieren" }));
    expect(writeText).toHaveBeenCalledWith("Anna");

    await user.clear(value);
    await user.type(value, "Lena");
    expect(within(document.querySelector(".tree-row--selected") as HTMLElement).getByText("Lena")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(screen.getByRole("textbox", { name: "Wert" })).toHaveValue("Anna");
  });

  it("startet den Werteditor per Doppelklick auf die freie Fläche eines leeren Blattelements", async () => {
    await openSampleFile("/fake/empty.xml");
    const emptyRow = screen.getByText("empty", { selector: ".tree-row__name" }).closest(".tree-row") as HTMLElement;
    fireEvent.doubleClick(emptyRow);
    expect(within(emptyRow).getByRole("textbox")).toBeInTheDocument();

    const parentRow = screen.getByText("parent", { selector: ".tree-row__name" }).closest(".tree-row") as HTMLElement;
    fireEvent.doubleClick(parentRow);
    expect(within(parentRow).queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("bietet die schnellen Einfüge-Buttons an und deaktiviert sie ohne passende Auswahl", async () => {
    const user = await openSampleFile();
    const sibling = screen.getByRole("button", { name: "Geschwister anlegen" });
    const child = screen.getByRole("button", { name: "Kind hinzufügen" });
    expect(sibling).toBeDisabled();
    expect(child).toBeDisabled();

    await user.click(screen.getAllByText("person")[0]!);
    expect(sibling).toBeEnabled();
    expect(child).toBeEnabled();
    await user.click(child);
    expect(screen.getAllByDisplayValue("node")).toHaveLength(1);
  });

  it("zeigt 'Kein Knoten ausgewählt' ohne Auswahl", async () => {
    await openSampleFile();
    expect(screen.getByText("Kein Knoten ausgewählt")).toBeInTheDocument();
  });

  it("klappt den sichtbaren Baum per NumPad * auf und per NumPad / zu", async () => {
    await openSampleFile();

    fireEvent.keyDown(window, { key: "*", code: "NumpadMultiply" });
    expect(await screen.findByText("Anna")).toBeInTheDocument();
    expect(screen.getByText("Hamburg")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "/", code: "NumpadDivide" });
    expect(screen.getByText("catalog")).toBeInTheDocument();
    expect(screen.queryByText("Anna")).not.toBeInTheDocument();
  });

  it("bietet die Baumaktionen im Ansichtsmenü an", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("menuitem", { name: "Ansicht" }));
    expect(screen.getByRole("menuitem", { name: /Alles aufklappen/ })).toHaveTextContent("NumPad *");
    expect(screen.getByRole("menuitem", { name: /Alles zuklappen/ })).toHaveTextContent("NumPad /");
  });
});

describe("Umbenennen (Doppelklick auf Namen / F2)", () => {
  it("Doppelklick auf den Namen aktiviert Umbenennen; Enter uebernimmt", async () => {
    const user = await openSampleFile();
    await user.dblClick(screen.getAllByText("person")[0]!);
    const input = screen.getByDisplayValue("person");
    await user.clear(input);
    await user.type(input, "human");
    await user.keyboard("{Enter}");
    expect(screen.queryByDisplayValue("person")).not.toBeInTheDocument();
    // "human" also shows up in the (still-selected) attributes panel's node-name display —
    // scope to the tree row specifically to avoid an ambiguous multi-match.
    expect(screen.getByText("human", { selector: ".tree-row__name" })).toBeInTheDocument();
    expect(screen.getAllByText("person", { selector: ".tree-row__name" })).toHaveLength(1);
  });

  it("weist einen ungültigen XML-Namen mit Hinweis zurück, statt eine unlesbare Datei zu erzeugen", async () => {
    const user = await openSampleFile();
    await user.dblClick(screen.getAllByText("person")[0]!);
    const input = screen.getByDisplayValue("person");
    await user.clear(input);
    await user.type(input, "my item");
    await user.keyboard("{Enter}");

    expect(await screen.findByText(/„my item“ ist kein gültiger XML-Name/)).toBeInTheDocument();
    expect(screen.getAllByText("person", { selector: ".tree-row__name" })).toHaveLength(2);
  });

  it("Escape bricht das Umbenennen ohne Aenderung ab", async () => {
    const user = await openSampleFile();
    await user.dblClick(screen.getAllByText("person")[0]!);
    const input = screen.getByDisplayValue("person");
    await user.clear(input);
    await user.type(input, "human");
    await user.keyboard("{Escape}");
    expect(screen.queryByText("human")).not.toBeInTheDocument();
    expect(screen.getAllByText("person", { selector: ".tree-row__name" })).toHaveLength(2);
  });

  it("F2 aktiviert Umbenennen fuer den ausgewaehlten Knoten", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByText("catalog"));
    fireEvent.keyDown(window, { key: "F2" });
    expect(screen.getByDisplayValue("catalog")).toBeInTheDocument();
  });
});

describe("Wert editieren (Doppelklick / Enter) und Undo/Redo", () => {
  async function expandFirstPerson(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getAllByText("person")[0]!);
    return screen.findByText("Berlin");
  }

  it("Doppelklick auf einen Blattwert editiert ihn, Blur uebernimmt", async () => {
    const user = await openSampleFile();
    const cityValue = await expandFirstPerson(user);
    await user.dblClick(cityValue);
    const input = screen.getByDisplayValue("Berlin");
    expect(input.tagName).toBe("TEXTAREA");
    expect(input).toHaveClass("tree-row__editor--multiline");
    expect(input).toHaveAttribute("rows", "1");
    await user.clear(input);
    await user.type(input, "München");
    fireEvent.blur(input);
    expect(await findTreeText("München")).toBeInTheDocument();
    expect(queryTreeText("Berlin")).not.toBeInTheDocument();
  });

  it("Enter editiert den Wert des ausgewaehlten Blattknotens", async () => {
    const user = await openSampleFile();
    const cityValue = await expandFirstPerson(user);
    await user.click(cityValue); // selektiert die city-Zeile
    fireEvent.keyDown(window, { key: "Enter" });
    expect(screen.getByDisplayValue("Berlin")).toBeInTheDocument();
  });

  it("Strg+Z macht die letzte Bearbeitung rueckgaengig, Strg+Y stellt sie wieder her", async () => {
    const user = await openSampleFile();
    const cityValue = await expandFirstPerson(user);
    await user.dblClick(cityValue);
    const input = screen.getByDisplayValue("Berlin");
    await user.clear(input);
    await user.type(input, "München");
    await user.keyboard("{Enter}");
    await findTreeText("München");

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(await findTreeText("Berlin")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "y", ctrlKey: true });
    expect(await findTreeText("München")).toBeInTheDocument();
  });
});

describe("Pfeiltasten-Navigation", () => {
  it("Auf/Ab bewegt die Auswahl durch sichtbare Zeilen", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByText("catalog")); // selektiert; der offene Container bleibt offen
    fireEvent.keyDown(window, { key: "ArrowRight" }); // -> person P-1
    expect(screen.getByText("person", { selector: ".attributes-panel__node-name" })).toBeInTheDocument();
    expect(screen.getByDisplayValue("P-1")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "ArrowDown" }); // -> person P-2
    expect(screen.getByDisplayValue("P-2")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "ArrowUp" }); // -> zurueck zu P-1
    expect(screen.getByDisplayValue("P-1")).toBeInTheDocument();
  });

  it("Rechts klappt auf bzw. geht ins erste Kind, Links klappt zu bzw. geht zum Elternknoten", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!); // selektiert + expandiert P-1
    await screen.findByText("Anna");

    fireEvent.keyDown(window, { key: "ArrowRight" }); // bereits offen -> erstes Kind ("name")
    expect(screen.getByText("name", { selector: ".attributes-panel__node-name" })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "ArrowLeft" }); // Blatt -> zurueck zum Elternknoten
    expect(screen.getByText("person", { selector: ".attributes-panel__node-name" })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "ArrowLeft" }); // offener Container -> zuklappen
    expect(screen.queryByText("Anna")).not.toBeInTheDocument();
  });
});

describe("Attribute hinzufuegen/aendern/entfernen", () => {
  it("aendert einen bestehenden Attributwert live im Baum", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!);
    const idInput = screen.getByDisplayValue("P-1");
    await user.clear(idInput);
    await user.type(idInput, "P-99");
    expect(await screen.findByText('id="P-99"')).toBeInTheDocument();
  });

  it("legt ein Attribut SOFORT beim Tippen an (kein '+' mehr) und entfernt es wieder", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!);

    // Erster Buchstabe im Namensfeld erzeugt das Attribut sofort sichtbar im Baum …
    await user.type(screen.getByPlaceholderText("Name"), "r");
    expect(await screen.findByText(/\br=""/)).toBeInTheDocument();
    // … der Fokus springt in die neue Zeile, dort wird weitergetippt.
    await user.keyboard("ole");
    expect(await screen.findByText(/role=""/)).toBeInTheDocument();

    await user.type(screen.getByRole("textbox", { name: "role" }), "admin");
    expect(await screen.findByText(/role="admin"/)).toBeInTheDocument();

    // Die ganze Namens-Tippkette (anlegen + 3 weitere Buchstaben) ist EIN Undo-Schritt:
    fireEvent.keyDown(window, { key: "z", ctrlKey: true }); // Wert-Tippkette weg
    fireEvent.keyDown(window, { key: "z", ctrlKey: true }); // Attribut komplett weg
    expect(screen.queryByText(/role/)).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: "y", ctrlKey: true });
    fireEvent.keyDown(window, { key: "y", ctrlKey: true });
    expect(await screen.findByText(/role="admin"/)).toBeInTheDocument();

    const removeButtons = screen.getAllByTitle("Attribut entfernen");
    await user.click(removeButtons[removeButtons.length - 1]!);
    expect(screen.queryByText(/role="admin"/)).not.toBeInTheDocument();
    expect(screen.getByText(/id="P-1"/)).toBeInTheDocument();
  });

  it("Attributnamen sind editierbar (live, als ein Undo-Schritt)", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!);
    const nameInput = screen.getByDisplayValue("id");
    await user.clear(nameInput);
    await user.type(nameInput, "key");
    expect(await screen.findByText(/key="P-1"/)).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(await screen.findByText(/id="P-1"/)).toBeInTheDocument();
  });
});

describe("Knoten einfuegen/loeschen/duplizieren", () => {
  it("'Kind hinzufuegen' springt direkt in die Namens-Eingabe; 'Loeschen' entfernt den Knoten", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByText("catalog"));
    await clickMenuItem(user, "Bearbeiten", "Kind hinzufügen Strg+Shift++");

    // Der neue Knoten steht sofort im Namens-Editor (vorbelegt mit "node").
    const input = screen.getByDisplayValue("node");
    await user.clear(input);
    await user.type(input, "extra");
    await user.keyboard("{Enter}");
    const created = await screen.findByText("extra", { selector: ".tree-row__name" });

    await user.click(created);
    await clickMenuItem(user, "Bearbeiten", "Löschen Entf");
    expect(screen.queryByText("extra")).not.toBeInTheDocument();
  });

  it("Strg+Plus auf der Wurzel legt ein Kind an (keine Geschwister-Ebene möglich)", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByText("catalog"));
    fireEvent.keyDown(window, { key: "+", ctrlKey: true });
    expect(screen.getByDisplayValue("node")).toBeInTheDocument();
  });

  it("Strg+Shift+Plus auf der Wurzel legt ebenfalls ein Kind an", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByText("catalog"));
    fireEvent.keyDown(window, { key: "+", ctrlKey: true, shiftKey: true });
    expect(screen.getByDisplayValue("node")).toBeInTheDocument();
  });

  it("Strg+Plus (ohne Shift) fügt bei einem Nicht-Wurzel-Knoten ein Geschwister ein, nicht ein Kind", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!); // aufklappen
    await user.click(screen.getByText("Anna")); // Blattknoten "name" auswählen
    fireEvent.keyDown(window, { key: "+", ctrlKey: true });
    const input = screen.getByDisplayValue("node");
    await user.clear(input);
    await user.type(input, "extra");
    await user.keyboard("{Enter}");

    const extraRow = screen.getByText("extra", { selector: ".tree-row__name" }).closest(".tree-row") as HTMLElement;
    const nameRow = screen.getByText("name", { selector: ".tree-row__name" }).closest(".tree-row") as HTMLElement;
    expect(indentPx(extraRow)).toBe(indentPx(nameRow)); // gleiche Ebene wie "name"/"city"
  });

  it("Strg+Shift+Plus fügt bei einem Nicht-Wurzel-Knoten ein Kind eine Ebene tiefer ein", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!); // Nicht-Wurzel-Knoten "person" auswählen
    fireEvent.keyDown(window, { key: "+", ctrlKey: true, shiftKey: true });
    const input = screen.getByDisplayValue("node");
    await user.clear(input);
    await user.type(input, "extra");
    await user.keyboard("{Enter}");

    const extraRow = screen.getByText("extra", { selector: ".tree-row__name" }).closest(".tree-row") as HTMLElement;
    const personRow = screen.getAllByText("person", { selector: ".tree-row__name" })[0]!.closest(".tree-row") as HTMLElement;
    expect(indentPx(extraRow)).toBeCloseTo(indentPx(personRow) + 2 * chPx(personRow), 0); // Standard: 2 Zeichen je Ebene
  });

  it("Strg+Shift+Plus tut bei einem Knoten mit Text nichts (der Text ginge beim Speichern verloren)", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!); // aufklappen
    await user.click(screen.getByText("Anna")); // Blattknoten "name" auswählen
    fireEvent.keyDown(window, { key: "+", ctrlKey: true, shiftKey: true });
    expect(screen.queryByDisplayValue("node")).not.toBeInTheDocument();
    expect(queryTreeText("Anna")).toBeInTheDocument();
  });

  it("Strg+D dupliziert den ausgewaehlten Knoten samt Unterbaum als naechstes Geschwister", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!);
    fireEvent.keyDown(window, { key: "d", ctrlKey: true });
    expect(screen.getAllByText("person", { selector: ".tree-row__name" })).toHaveLength(3);
    expect(screen.getAllByText(/id="P-1"/)).toHaveLength(2);

    // EIN Undo-Schritt entfernt das Duplikat wieder.
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(screen.getAllByText("person", { selector: ".tree-row__name" })).toHaveLength(2);
  });
});

describe("Mehrfachauswahl im Baum", () => {
  /** Rows are selected via their .tree-row wrapper, so Ctrl/Shift land on the same element a
   * real click would hit. */
  function rowOf(text: string, index = 0): HTMLElement {
    return screen.getAllByText(text, { selector: ".tree-row__name" })[index]!.closest(".tree-row") as HTMLElement;
  }

  function selectedRowCount(): number {
    return document.querySelectorAll(".tree-row--selected").length;
  }

  it("Strg+Klick waehlt einen zweiten Knoten hinzu und wieder ab", async () => {
    const user = await openSampleFile();
    await user.click(rowOf("person", 0));
    expect(selectedRowCount()).toBe(1);

    fireEvent.click(rowOf("person", 1), { ctrlKey: true });
    expect(selectedRowCount()).toBe(2);

    fireEvent.click(rowOf("person", 1), { ctrlKey: true });
    expect(selectedRowCount()).toBe(1);
  });

  it("Strg+Klick klappt den Knoten NICHT auf (reine Auswahl-Geste)", async () => {
    await openSampleFile(); // catalog aufgeklappt, beide person-Knoten zugeklappt
    const rowsBefore = document.querySelectorAll(".tree-row").length;

    fireEvent.click(rowOf("person", 0), { ctrlKey: true });
    expect(document.querySelectorAll(".tree-row").length).toBe(rowsBefore);
    expect(selectedRowCount()).toBe(1);
  });

  it("Shift+Klick waehlt den ganzen Bereich zwischen Anker und Ziel", async () => {
    const user = await openSampleFile();
    await user.click(rowOf("person", 0)); // klappt P-1 auf: catalog, person, name, city, person
    fireEvent.click(rowOf("city"), { shiftKey: true });
    expect(selectedRowCount()).toBe(3); // person, name, city
  });

  it("Shift+Pfeiltaste erweitert die Auswahl und schrumpft sie bei Richtungswechsel wieder", async () => {
    const user = await openSampleFile();
    await user.click(rowOf("person", 0)); // klappt P-1 auf: catalog, person, name, city, person
    await user.click(rowOf("name")); // Blattknoten — ein Klick darauf klappt nichts um
    expect(selectedRowCount()).toBe(1);

    fireEvent.keyDown(window, { key: "ArrowDown", shiftKey: true });
    expect(selectedRowCount()).toBe(2); // name + city

    fireEvent.keyDown(window, { key: "ArrowDown", shiftKey: true });
    expect(selectedRowCount()).toBe(3); // name + city + person(P-2)

    fireEvent.keyDown(window, { key: "ArrowUp", shiftKey: true });
    expect(selectedRowCount()).toBe(2); // schrumpft wieder statt in die andere Richtung zu wachsen
  });

  it("Pfeiltaste OHNE Shift kollabiert die Mehrfachauswahl auf einen Knoten", async () => {
    const user = await openSampleFile();
    await user.click(rowOf("person", 0));
    fireEvent.click(rowOf("person", 1), { ctrlKey: true });
    expect(selectedRowCount()).toBe(2);

    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(selectedRowCount()).toBe(1);
  });

  it("Entf loescht alle ausgewaehlten Knoten als EINEN Undo-Schritt", async () => {
    const user = await openSampleFile();
    await user.click(rowOf("person", 0));
    fireEvent.click(rowOf("person", 1), { ctrlKey: true });

    fireEvent.keyDown(window, { key: "Delete" });
    expect(screen.queryAllByText("person", { selector: ".tree-row__name" })).toHaveLength(0);

    fireEvent.keyDown(window, { key: "z", ctrlKey: true }); // ein einziges Undo
    expect(screen.getAllByText("person", { selector: ".tree-row__name" })).toHaveLength(2);
  });

  it("Strg+D dupliziert alle ausgewaehlten Knoten als EINEN Undo-Schritt", async () => {
    const user = await openSampleFile();
    await user.click(rowOf("person", 0));
    fireEvent.click(rowOf("person", 1), { ctrlKey: true });

    fireEvent.keyDown(window, { key: "d", ctrlKey: true });
    expect(screen.getAllByText("person", { selector: ".tree-row__name" })).toHaveLength(4);
    const personRows = Array.from(document.querySelectorAll(".tree-row")).filter(
      (row) => row.querySelector(".tree-row__name")?.textContent === "person",
    );
    expect(personRows.map((row) => row.querySelector(".tree-row__attrs")?.textContent)).toEqual([
      'id="P-1"',
      'id="P-2"',
      'id="P-1"',
      'id="P-2"',
    ]);

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(screen.getAllByText("person", { selector: ".tree-row__name" })).toHaveLength(2);
  });

  it("Strg+C kopiert mehrere Knoten als aufeinanderfolgende Fragmente", async () => {
    const user = await openSampleFile();
    stubClipboard();
    await user.click(rowOf("person", 0));
    fireEvent.click(rowOf("person", 1), { ctrlKey: true });

    fireEvent.keyDown(window, { key: "c", ctrlKey: true });
    const copied = writeText.mock.calls[0]![0] as string;
    expect(copied).toContain('<person id="P-1">');
    expect(copied).toContain('<person id="P-2">');
  });

  it("Das Attribute-Panel zeigt bei Mehrfachauswahl die Anzahl statt einer Tabelle", async () => {
    const user = await openSampleFile();
    await user.click(rowOf("person", 0));
    expect(screen.getByDisplayValue("P-1")).toBeInTheDocument(); // Einzelauswahl: Tabelle

    fireEvent.click(rowOf("person", 1), { ctrlKey: true });
    expect(screen.getByText("2 Knoten ausgewählt")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("P-1")).not.toBeInTheDocument();
  });

  it("Umbenennen bleibt bei Mehrfachauswahl aus (F2 wirkt nur auf genau einen Knoten)", async () => {
    const user = await openSampleFile();
    await user.click(rowOf("person", 0));
    fireEvent.click(rowOf("person", 1), { ctrlKey: true });

    fireEvent.keyDown(window, { key: "F2" });
    expect(screen.queryByDisplayValue("person")).not.toBeInTheDocument();
  });

  it("Rechtsklick auf einen NICHT ausgewaehlten Knoten kollabiert die Auswahl auf diesen", async () => {
    const user = await openSampleFile();
    await user.click(rowOf("person", 0));
    fireEvent.click(rowOf("person", 1), { ctrlKey: true });
    expect(selectedRowCount()).toBe(2);

    fireEvent.contextMenu(rowOf("catalog"));
    expect(selectedRowCount()).toBe(1);
  });

  it("Rechtsklick auf einen bereits ausgewaehlten Knoten behaelt die Mehrfachauswahl", async () => {
    const user = await openSampleFile();
    await user.click(rowOf("person", 0));
    fireEvent.click(rowOf("person", 1), { ctrlKey: true });

    fireEvent.contextMenu(rowOf("person", 1));
    expect(selectedRowCount()).toBe(2);
  });

  it("Menüleiste: Knoten kopieren wirkt auch bei Mehrfachauswahl, wie Strg+C", async () => {
    const user = await openSampleFile();
    stubClipboard();
    await user.click(rowOf("person", 0));
    fireEvent.click(rowOf("person", 1), { ctrlKey: true });

    await clickMenuItem(user, "Bearbeiten", "Knoten kopieren Strg+C");

    expect(writeText).toHaveBeenCalledTimes(1);
    const copied = writeText.mock.calls[0]![0] as string;
    expect(copied).toContain('<person id="P-1">');
    expect(copied).toContain('<person id="P-2">');
  });
});

describe("Knoten kopieren/einfuegen ueber die System-Zwischenablage", () => {
  it("Strg+C serialisiert den Knoten als XML-Fragment in die Zwischenablage", async () => {
    const user = await openSampleFile();
    stubClipboard();
    await user.click(screen.getAllByText("person")[0]!);
    fireEvent.keyDown(window, { key: "c", ctrlKey: true });
    expect(writeText).toHaveBeenCalledTimes(1);
    const copied = writeText.mock.calls[0]![0] as string;
    expect(copied).toContain('<person id="P-1">');
    expect(copied).toContain("<city>Berlin</city>");
  });

  it("Strg+V parst die Zwischenablage und fuegt sie als naechstes Geschwister ein", async () => {
    const user = await openSampleFile();
    stubClipboard();
    readText.mockResolvedValue('<extra flag="x"><sub>1</sub></extra>');
    await user.click(screen.getAllByText("person")[0]!);
    fireEvent.keyDown(window, { key: "v", ctrlKey: true });

    expect(await screen.findByText("extra", { selector: ".tree-row__name" })).toBeInTheDocument();
    expect(screen.getByText('flag="x"')).toBeInTheDocument();
  });

  it("ungueltiger Zwischenablage-Inhalt zeigt eine Fehlermeldung statt einzufuegen", async () => {
    const user = await openSampleFile();
    stubClipboard();
    readText.mockResolvedValue("kein xml <<<");
    await user.click(screen.getAllByText("person")[0]!);
    fireEvent.keyDown(window, { key: "v", ctrlKey: true });

    expect(
      await screen.findByText("Zwischenablage enthält kein gültiges, benanntes Fragment"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("person", { selector: ".tree-row__name" })).toHaveLength(2);
  });
});

describe("Suchen und Ersetzen (Panel unten)", () => {
  it("Strg+F öffnet und fokussiert die Suche auch aus einem normalen Textfeld", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!);
    const attributeValue = screen.getByDisplayValue("P-1");
    attributeValue.focus();

    fireEvent.keyDown(attributeValue, { key: "f", ctrlKey: true });

    const query = await screen.findByPlaceholderText("Suchbegriff…");
    await waitFor(() => expect(document.activeElement).toBe(query));
  });

  it("erneutes Cmd+F erhält Suchzustand und Treffer und markiert den ganzen Suchtext", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    const query = screen.getByPlaceholderText("Suchbegriff…") as HTMLInputElement;
    await user.type(query, "person");
    await user.click(screen.getByRole("button", { name: "Finden" }));
    expect(await screen.findByText("1/2")).toBeInTheDocument();
    screen.getByPlaceholderText("Ersetzen durch…").focus();

    fireEvent.keyDown(document.activeElement!, { key: "f", metaKey: true });

    await waitFor(() => expect(document.activeElement).toBe(query));
    expect(query).toHaveValue("person");
    expect(query.selectionStart).toBe(0);
    expect(query.selectionEnd).toBe("person".length);
    expect(screen.getByText("1/2")).toBeInTheDocument();
  });

  it("Strg+F übergeht keinen modalen Dialog", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    await user.click(screen.getByRole("tab", { name: "Dateien & Start" }));
    const setting = screen.getByRole("checkbox", { name: /Automatisch neu laden/ });
    setting.focus();

    const notCanceled = fireEvent.keyDown(setting, { key: "f", ctrlKey: true });

    expect(notCanceled).toBe(false);
    expect(document.activeElement).toBe(setting);
    expect(screen.getByText("Einstellungen", { selector: "h2" })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Suchbegriff…")).not.toBeInTheDocument();
  });

  it("Strg+F bleibt ohne geöffnetes Dokument wirkungslos", () => {
    renderApp();

    fireEvent.keyDown(window, { key: "f", ctrlKey: true });

    expect(screen.queryByPlaceholderText("Suchbegriff…")).not.toBeInTheDocument();
  });

  it("Strg+F lässt auch einen modalen Dialog auf dem Startscreen unberührt", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getAllByRole("button", { name: "Neues Dokument" })[0]!);
    const xmlButton = screen.getByRole("button", { name: "XML" });
    xmlButton.focus();

    const notCanceled = fireEvent.keyDown(xmlButton, { key: "f", ctrlKey: true });

    expect(notCanceled).toBe(false);
    expect(document.activeElement).toBe(xmlButton);
    expect(screen.queryByPlaceholderText("Suchbegriff…")).not.toBeInTheDocument();
  });

  it("findet einen Wert-Treffer, expandiert den Baum automatisch und selektiert ihn", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    await user.type(screen.getByPlaceholderText("Suchbegriff…"), "berlin");
    await user.click(screen.getByRole("button", { name: "Finden" }));

    expect(await screen.findByText("1/1")).toBeInTheDocument();
    // "city" saß in einem eingeklappten person-Knoten -- der Treffer muss ihn automatisch aufklappen.
    expect(await screen.findByText("Berlin", { selector: ".tree-row__preview" })).toBeInTheDocument();
    expect(screen.getByText("city", { selector: ".attributes-panel__node-name" })).toBeInTheDocument();
  });

  it("startete die Suche nach dem Einfügen eines Suchbegriffs automatisch", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    await user.click(screen.getByPlaceholderText("Suchbegriff…"));

    await user.paste("Berlin");

    expect(await screen.findByText("1/1")).toBeInTheDocument();
  });

  it("löscht die Trefferliste wieder, wenn der Suchbegriff unter drei Zeichen fällt", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    const query = screen.getByPlaceholderText("Suchbegriff…");
    await user.paste("person");
    expect(await screen.findByText("1/2")).toBeInTheDocument();

    await user.clear(query);
    await user.type(query, "pe");

    await waitFor(() => expect(screen.queryByText("1/2")).not.toBeInTheDocument());
  });

  it("aktualisiert die Treffer automatisch nach einer Suchoptionsänderung", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    await user.paste("Berlin");
    expect(await screen.findByText("1/1")).toBeInTheDocument();

    await user.selectOptions(screen.getByRole("combobox"), "name");

    await waitFor(() => expect(screen.queryByText("1/1")).not.toBeInTheDocument());
  });

  it("aktualisiert die Treffer automatisch nach einer Dokumentänderung", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    await user.paste("person");
    expect(await screen.findByText("1/2")).toBeInTheDocument();

    await user.dblClick(screen.getAllByText("person", { selector: ".tree-row__name" })[0]!);
    const nameInput = screen.getAllByDisplayValue("person").find((element) => element.classList.contains("tree-row__editor"))!;
    await user.clear(nameInput);
    await user.type(nameInput, "human");
    await user.keyboard("{Enter}");

    expect(await screen.findByText("1/1")).toBeInTheDocument();
  });

  it("zeigt die Treffer als klickbare Liste; Klick springt zum Knoten", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    await user.type(screen.getByPlaceholderText("Suchbegriff…"), "person");
    await user.click(screen.getByRole("button", { name: "Finden" }));
    expect(await screen.findByText("1/2")).toBeInTheDocument();

    // Zwei Ergebniszeilen mit indiziertem Pfad; Klick auf die zweite selektiert P-2.
    const second = screen.getByText("person[1]", { selector: ".search-panel__result-path" });
    await user.click(second);
    expect(screen.getByDisplayValue("P-2")).toBeInTheDocument();
    expect(await screen.findByText("2/2")).toBeInTheDocument();
  });

  it("'Weiter'/'Zurück' navigiert zyklisch zwischen mehreren Treffern", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    await user.type(screen.getByPlaceholderText("Suchbegriff…"), "person");
    await user.click(screen.getByRole("button", { name: "Finden" }));
    expect(await screen.findByText("1/2")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Weiter" }));
    expect(await screen.findByText("2/2")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Weiter" })); // wraps around
    expect(await screen.findByText("1/2")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Zurück" }));
    expect(await screen.findByText("2/2")).toBeInTheDocument();
  });

  it("Filtermodus reduziert den Baum auf Treffer + Vorfahren", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    await user.type(screen.getByPlaceholderText("Suchbegriff…"), "Berlin");
    await user.click(screen.getByRole("checkbox", { name: "Filtern" }));
    await user.click(screen.getByRole("button", { name: "Finden" }));

    // Sichtbar: catalog (Vorfahre), person P-1 (Vorfahre), city (Treffer) — sonst nichts.
    expect(await screen.findByText("Berlin", { selector: ".tree-row__preview" })).toBeInTheDocument();
    expect(screen.getAllByText("person", { selector: ".tree-row__name" })).toHaveLength(1);
    expect(screen.queryByText("Anna")).not.toBeInTheDocument();
    expect(screen.queryByText("Hamburg")).not.toBeInTheDocument();

    // Filter-Haken raus -> voller Baum wieder da (person P-2 wieder sichtbar).
    await user.click(screen.getByRole("checkbox", { name: "Filtern" }));
    expect(screen.getAllByText("person", { selector: ".tree-row__name" })).toHaveLength(2);
  });

  it("'Nur im ausgewaehlten Unterbaum' beschraenkt die Suche auf den selektierten Knoten", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!); // selektiert + expandiert P-1

    await user.click(screen.getByRole("button", { name: "Suchen" }));
    const checkbox = screen.getByRole("checkbox", { name: "Nur im ausgewählten Unterbaum" });
    expect(checkbox).not.toBeDisabled(); // ein Knoten ist ausgewaehlt

    await user.click(checkbox);
    await user.type(screen.getByPlaceholderText("Suchbegriff…"), "city");
    await user.click(screen.getByRole("button", { name: "Finden" }));

    // Ohne Unterbaum-Beschraenkung gaebe es zwei "city"-Treffer (P-1 und P-2); mit
    // Beschraenkung auf den selektierten P-1-Unterbaum nur einer.
    expect(await screen.findByText("1/1")).toBeInTheDocument();

    await user.click(checkbox); // Haken raus -> wieder das gesamte Dokument
    await user.click(screen.getByRole("button", { name: "Finden" }));
    expect(await screen.findByText("1/2")).toBeInTheDocument();
  });

  it("'Nur im ausgewaehlten Unterbaum' ist ohne Auswahl deaktiviert", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    expect(screen.getByRole("checkbox", { name: "Nur im ausgewählten Unterbaum" })).toBeDisabled();
  });

  it("Tab-Wechsel setzt das Suchpanel zurueck (kein Absturz durch Treffer des alten Dokuments)", async () => {
    // Regression: XML oeffnen, suchen, dann zweites Dokument oeffnen fuehrte zu
    // "computePaths: node ... is not root ..." weil die Ergebnisliste alte Knoten
    // gegen die neue Wurzel aufloeste.
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    await user.type(screen.getByPlaceholderText("Suchbegriff…"), "person");
    await user.click(screen.getByRole("button", { name: "Finden" }));
    expect(await screen.findByText("1/2")).toBeInTheDocument();

    vi.mocked(open).mockResolvedValueOnce("/fake/second.xml");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    expect(await screen.findByText("inventory")).toBeInTheDocument();

    // Panel ist zurueckgesetzt: keine alten Treffer, leeres Suchfeld.
    expect(screen.queryByText("1/2")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Suchbegriff…")).toHaveValue("");
  });

  it("'Alle ersetzen' aendert den Wert live und ist mit Strg+Z als EIN Schritt rueckgaengig machbar", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    await user.type(screen.getByPlaceholderText("Suchbegriff…"), "Anna");
    await user.type(screen.getByPlaceholderText("Ersetzen durch…"), "Anne");
    await user.click(screen.getByRole("button", { name: "Alle ersetzen" }));
    expect(await screen.findByText(/1 Ersetzung/)).toBeInTheDocument();

    await user.click(screen.getAllByText("person")[0]!);
    expect(await screen.findByText("Anne")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(await screen.findByText("Anna")).toBeInTheDocument();
  });

  it("'Alle ersetzen' auf mehreren Knoten-Namen gleichzeitig ist ebenfalls mit Strg+Z rueckgaengig machbar", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    await user.type(screen.getByPlaceholderText("Suchbegriff…"), "person");
    await user.selectOptions(screen.getByRole("combobox"), "name");
    await user.type(screen.getByPlaceholderText("Ersetzen durch…"), "human");
    await user.click(screen.getByRole("button", { name: "Alle ersetzen" }));
    expect(await screen.findByText(/2 Ersetzung/)).toBeInTheDocument();
    expect(screen.getAllByText("human", { selector: ".tree-row__name" })).toHaveLength(2);

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(await screen.findAllByText("person", { selector: ".tree-row__name" })).toHaveLength(2);
  });

  it("'Nur im ausgewählten Unterbaum' bleibt mit Filter im Unterbaum, auch ohne Treffer darin", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!); // P-1 auswählen
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    await user.click(screen.getByRole("checkbox", { name: "Nur im ausgewählten Unterbaum" }));
    await user.click(screen.getByRole("checkbox", { name: "Filtern" }));
    await user.type(screen.getByPlaceholderText("Suchbegriff…"), "Hamburg"); // steht nur in P-2
    await new Promise((resolve) => setTimeout(resolve, 600));

    expect(screen.queryByText("Hamburg", { selector: ".tree-row__preview" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Nur im ausgewählten Unterbaum" })).toBeChecked();

    // „Alle ersetzen“ darf in diesem Zustand nichts außerhalb des Unterbaums anfassen.
    await user.type(screen.getByPlaceholderText("Ersetzen durch…"), "Bremen");
    await user.click(screen.getByRole("button", { name: "Alle ersetzen" }));
    await user.click(screen.getByRole("checkbox", { name: "Filtern" }));
    await user.click(screen.getAllByText("person")[1]!); // P-2 aufklappen
    expect(await screen.findByText("Hamburg", { selector: ".tree-row__preview" })).toBeInTheDocument();
  });

  it("'Alle ersetzen' mit Regex kombiniert mit 'Nur im ausgewaehlten Unterbaum' ist ebenfalls rueckgaengig machbar", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!); // P-1 selektieren + aufklappen
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    await user.click(screen.getByRole("checkbox", { name: "Nur im ausgewählten Unterbaum" }));
    await user.click(screen.getByRole("checkbox", { name: "Regex" }));
    await user.type(screen.getByPlaceholderText("Suchbegriff…"), "^Ber.*$");
    await user.type(screen.getByPlaceholderText("Ersetzen durch…"), "Muenchen");
    await user.click(screen.getByRole("button", { name: "Alle ersetzen" }));
    expect(await screen.findByText(/1 Ersetzung/)).toBeInTheDocument();
    expect(await screen.findByText("Muenchen", { selector: ".tree-row__preview" })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(await screen.findByText("Berlin", { selector: ".tree-row__preview" })).toBeInTheDocument();
  });

  it("Pfeil hoch/runter bewegt nur die Markierung in der Trefferliste, Enter springt erst dann zum Treffer", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    const query = screen.getByPlaceholderText("Suchbegriff…");
    await user.type(query, "person");
    await user.keyboard("{Enter}"); // erstes Enter: frische Suche, springt sofort zu Treffer 1
    expect(await screen.findByText("1/2")).toBeInTheDocument();
    expect(screen.getByDisplayValue("P-1")).toBeInTheDocument();

    await user.keyboard("{ArrowDown}");
    expect(await screen.findByText("2/2")).toBeInTheDocument();
    expect(screen.getByDisplayValue("P-1")).toBeInTheDocument(); // Baum bisher unveraendert

    await user.keyboard("{Enter}");
    expect(screen.getByDisplayValue("P-2")).toBeInTheDocument();

    await user.keyboard("{ArrowUp}"); // wrap zurueck zu Treffer 1
    expect(await screen.findByText("1/2")).toBeInTheDocument();
    expect(screen.getByDisplayValue("P-2")).toBeInTheDocument(); // weiterhin unveraendert

    await user.keyboard("{Enter}");
    expect(screen.getByDisplayValue("P-1")).toBeInTheDocument();
  });

  it("Aendern des Suchbegriffs und erneutes Enter startet eine frische Suche ab Treffer 1", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    const query = screen.getByPlaceholderText("Suchbegriff…");
    await user.type(query, "person");
    await user.keyboard("{Enter}");
    expect(await screen.findByText("1/2")).toBeInTheDocument();
    await user.keyboard("{ArrowDown}");
    expect(await screen.findByText("2/2")).toBeInTheDocument();

    await user.clear(query);
    await user.type(query, "berlin");
    await user.keyboard("{Enter}");

    expect(await screen.findByText("1/1")).toBeInTheDocument();
    expect(await screen.findByText("Berlin", { selector: ".tree-row__preview" })).toBeInTheDocument();
  });

  it("Ziehen am oberen Rand des Suchpanels aendert dessen Hoehe", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    const handle = screen.getByRole("separator", { name: "Suchpanel-Höhe ändern" });
    const panel = handle.closest(".search-panel") as HTMLElement;
    const initialHeight = parseInt(panel.style.height, 10);

    fireEvent.pointerDown(handle, { clientY: 500 });
    fireEvent.pointerMove(window, { clientY: 400 }); // nach oben gezogen -> Panel wird hoeher
    fireEvent.pointerUp(window);

    expect(parseInt(panel.style.height, 10)).toBeGreaterThan(initialHeight);
  });

  it("Dock-Umschalter verschiebt die Suche in eine Sidebar-Tableiste neben Attribute; Tab-Wechsel dort erhaelt den Suchzustand", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    await user.click(screen.getByRole("button", { name: "Suche an den rechten Rand andocken" }));

    expect(screen.getByRole("tab", { name: "Attribute" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Suchen" })).toHaveAttribute("aria-selected", "true");

    const query = screen.getByPlaceholderText("Suchbegriff…");
    await user.type(query, "person");
    await user.click(screen.getByRole("button", { name: "Finden" }));
    expect(await screen.findByText("1/2")).toBeInTheDocument();

    // Zur Attribute-Ansicht wechseln (Suchtab bleibt da) und wieder zurueck: Zustand erhalten.
    await user.click(screen.getByRole("tab", { name: "Attribute" }));
    expect(screen.getByPlaceholderText("Suchbegriff…")).not.toBeVisible();
    await user.click(screen.getByRole("tab", { name: "Suchen" }));
    expect(screen.getByPlaceholderText("Suchbegriff…")).toHaveValue("person");
    expect(screen.getByText("1/2")).toBeInTheDocument();
  });

  it("Toolbar-Suchen schaltet auch im Rechts-Dock zwischen Suche und Attributen um", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    await user.click(screen.getByRole("button", { name: "Suche an den rechten Rand andocken" }));
    await user.click(screen.getByRole("tab", { name: "Attribute" }));

    await user.click(screen.getByRole("button", { name: "Suchen" }));
    expect(screen.getByRole("tab", { name: "Suchen" })).toHaveAttribute("aria-selected", "true");

    await user.click(screen.getByRole("button", { name: "Suchen" }));
    expect(screen.getByRole("tab", { name: "Attribute" })).toHaveAttribute("aria-selected", "true");
  });

  it("Ziehen am linken Rand der rechten Sidebar aendert deren Breite", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    await user.click(screen.getByRole("button", { name: "Suche an den rechten Rand andocken" }));

    const handle = screen.getByRole("separator", { name: "Sidebar-Breite ändern" });
    const sidebar = handle.closest(".right-sidebar") as HTMLElement;
    const initialWidth = parseInt(sidebar.style.width, 10);

    fireEvent.pointerDown(handle, { clientX: 500 });
    fireEvent.pointerMove(window, { clientX: 400 }); // nach links gezogen -> Sidebar wird breiter
    fireEvent.pointerUp(window);

    expect(parseInt(sidebar.style.width, 10)).toBeGreaterThan(initialWidth);
  });

  it("Esc im Rechts-Dock schliesst nur den Suche-Tab (Sidebar bleibt, Suchzustand bleibt erhalten)", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    await user.click(screen.getByRole("button", { name: "Suche an den rechten Rand andocken" }));
    const query = screen.getByPlaceholderText("Suchbegriff…");
    await user.type(query, "person");
    await user.keyboard("{Escape}");

    expect(screen.getByRole("tab", { name: "Attribute" })).toHaveAttribute("aria-selected", "true");
    const searchTab = screen.getByRole("tab", { name: "Suchen" });
    expect(searchTab).toBeInTheDocument();

    await user.click(searchTab);
    expect(screen.getByPlaceholderText("Suchbegriff…")).toHaveValue("person");
  });

  it("Rechtsklick auf einen Suchtreffer oeffnet ein Kontextmenue mit allen 3 Pfad-Varianten", async () => {
    const user = await openSampleFile();
    stubClipboard();
    await user.click(screen.getByRole("button", { name: "Suchen" }));
    await user.type(screen.getByPlaceholderText("Suchbegriff…"), "person");
    await user.click(screen.getByRole("button", { name: "Finden" }));
    expect(await screen.findByText("1/2")).toBeInTheDocument();

    const secondRow = screen.getByText("person[1]", { selector: ".search-panel__result-path" }).closest("tr")!;
    fireEvent.contextMenu(secondRow);
    expect(screen.getByRole("menu")).toBeInTheDocument();

    await user.click(screen.getByRole("menuitem", { name: "Pfad kopieren" }));
    expect(writeText).toHaveBeenCalledWith("person[1]");

    fireEvent.contextMenu(secondRow);
    await user.click(screen.getByRole("menuitem", { name: "Pfad kopieren (statisch)" }));
    expect(writeText).toHaveBeenCalledWith("person");

    fireEvent.contextMenu(secondRow);
    await user.click(screen.getByRole("menuitem", { name: /Vollständigen Pfad kopieren/ }));
    expect(writeText).toHaveBeenCalledWith("catalog.person");
  });

  it("blendet Namespace-Praefixe in der Trefferliste standardmaessig aus; Einstellung schaltet sie wieder ein", async () => {
    vi.mocked(open).mockResolvedValueOnce("/fake/namespaced.xml");
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText(/CrossIndustryInvoice/); // Baum zeigt den Namespace-Praefix unveraendert

    await user.click(screen.getByRole("button", { name: "Suchen" }));
    await user.type(screen.getByPlaceholderText("Suchbegriff…"), "ExchangedDocument");
    await user.click(screen.getByRole("button", { name: "Finden" }));
    expect(await screen.findByText("1/1")).toBeInTheDocument();

    // Default: Namespace-Praefixe im Pfad ausgeblendet; Treffer-Text zeigt den Elementinhalt
    // (hier: Kindanzahl, da ExchangedDocument selbst keinen Textwert hat).
    expect(screen.getByText("ExchangedDocument", { selector: ".search-panel__result-path" })).toBeInTheDocument();
    expect(screen.getByText("(1)", { selector: ".search-panel__result-text" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    await user.click(screen.getByRole("tab", { name: "Suche" }));
    await user.click(screen.getByRole("checkbox", { name: "Namespace-Präfixe in der Trefferliste anzeigen" }));
    await user.click(screen.getByRole("button", { name: "Schließen" }));

    expect(
      screen.getByText("ram:ExchangedDocument", { selector: ".search-panel__result-path" }),
    ).toBeInTheDocument();
    expect(screen.getByText("(1)", { selector: ".search-panel__result-text" })).toBeInTheDocument();
  });
});

describe("Pfad kopieren", () => {
  it("kopiert den indizierten und den statischen Pfad des ausgewaehlten Knotens in die Zwischenablage", async () => {
    const user = await openSampleFile();
    stubClipboard();
    await user.click(screen.getAllByText("person")[1]!); // zweiten person-Knoten (id="P-2") aufklappen
    const cityValue = await screen.findByText("Hamburg");
    await user.click(cityValue); // selektiert die "city"-Zeile

    await clickMenuItem(user, "Bearbeiten", "Pfad kopieren");
    expect(writeText).toHaveBeenCalledWith("person[1].city");
    expect(await screen.findByText("Pfad kopiert")).toBeInTheDocument();

    await clickMenuItem(user, "Bearbeiten", "Pfad kopieren (statisch)");
    expect(writeText).toHaveBeenCalledWith("person.city");
  });
});

describe("Kontextmenü und vollständiger Pfad", () => {
  it("Strg+Shift+C kopiert den vollstaendigen Pfad (mit Wurzel, ohne Indizes)", async () => {
    const user = await openSampleFile();
    stubClipboard();
    await user.click(screen.getAllByText("person")[1]!); // P-2 aufklappen + selektieren
    await user.click(await screen.findByText("Hamburg")); // city-Zeile selektieren

    fireEvent.keyDown(window, { key: "C", ctrlKey: true, shiftKey: true });
    expect(writeText).toHaveBeenCalledWith("catalog.person.city");
  });

  it("Rechtsklick selektiert die Zeile und oeffnet das Menue; 'Vollständigen Pfad kopieren' funktioniert", async () => {
    const user = await openSampleFile();
    stubClipboard();
    const personRow = screen.getAllByText("person")[0]!.closest(".tree-row")!;
    fireEvent.contextMenu(personRow);

    expect(screen.getByRole("menu")).toBeInTheDocument();
    // Rechtsklick hat selektiert: Attribute-Panel zeigt P-1.
    expect(screen.getByDisplayValue("P-1")).toBeInTheDocument();

    await user.click(screen.getByRole("menuitem", { name: /Vollständigen Pfad kopieren/ }));
    expect(writeText).toHaveBeenCalledWith("catalog.person");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("'Löschen' ist im Menue fuer die Wurzel deaktiviert, fuer andere Knoten aktiv", async () => {
    await openSampleFile();
    fireEvent.contextMenu(screen.getByText("catalog").closest(".tree-row")!);
    expect(screen.getByRole("menuitem", { name: /Löschen/ })).toBeDisabled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    fireEvent.contextMenu(screen.getAllByText("person")[0]!.closest(".tree-row")!);
    expect(screen.getByRole("menuitem", { name: /Löschen/ })).toBeEnabled();
  });
});

describe("Speichern unter auf eine offene Datei", () => {
  it("schließt das offene Dokument, statt einen zweiten Tab für denselben Pfad zu behalten", async () => {
    const user = await openSampleFile();
    vi.mocked(open).mockResolvedValueOnce("/fake/second.xml");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("second.xml", { selector: ".tab__label" });

    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "take_pending_open_paths") return [];
      if (cmd === "write_text_file") return { mtimeMs: 1500, size: 100 };
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });
    vi.mocked(save).mockResolvedValue("/fake/sample.xml");
    fireEvent.keyDown(window, { key: "s", ctrlKey: true, shiftKey: true });

    await waitFor(() => expect(screen.queryByText("second.xml", { selector: ".tab__label" })).not.toBeInTheDocument());
    expect(screen.getAllByText("sample.xml", { selector: ".tab__label" })).toHaveLength(1);
    expect(screen.getByText("inventory", { selector: ".tree-row__name" })).toBeInTheDocument();
  });
});

describe("Fehler beim Öffnen", () => {
  it("ein fehlschlagender Pfad aus 'Öffnen mit' wird gemeldet und blockiert die folgenden nicht", async () => {
    renderApp();
    await waitFor(() => expect(eventMock.listeners.has("jaxel://pending-open-paths")).toBe(true));
    vi.mocked(invoke).mockImplementation(async (cmd: unknown, args?: unknown) => {
      if (cmd === "take_pending_open_paths") return ["/fake/fehlt.xml", "/fake/second.xml"];
      if (cmd === "read_text_file") {
        const path = (args as { path: string }).path;
        if (path === "/fake/fehlt.xml") throw new Error("Datei nicht gefunden");
        return { content: FILES[path]!, encoding: "UTF-8", mtimeMs: 1000, size: 100 };
      }
      if (cmd === "stat_file") return { mtimeMs: 1000, size: 100 };
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });
    await act(async () => eventMock.listeners.get("jaxel://pending-open-paths")!());

    expect(await screen.findByText("second.xml", { selector: ".tab__label" })).toBeInTheDocument();
    expect(screen.getByText(/„fehlt.xml“ konnte nicht geöffnet werden: Datei nicht gefunden/)).toBeInTheDocument();
  });
});

describe("Fokus-Ansicht ab Knoten", () => {
  it("'Fokus ab hier öffnen' zeigt nur den Unterbaum in einem neuen Tab", async () => {
    const user = await openSampleFile();
    fireEvent.contextMenu(screen.getAllByText("person")[0]!.closest(".tree-row")!); // P-1
    await user.click(screen.getByRole("menuitem", { name: "Fokus ab hier öffnen" }));

    // Neuer, aktiver Tab neben dem Datei-Tab.
    expect(await screen.findByText("person — sample.xml", { selector: ".tab__label" })).toBeInTheDocument();
    expect(screen.getByText("sample.xml", { selector: ".tab__label" })).toBeInTheDocument();

    // Nur der P-1-Unterbaum ist sichtbar (automatisch aufgeklappt) — nicht "catalog" oder P-2.
    expect(screen.getAllByText("person", { selector: ".tree-row__name" })).toHaveLength(1);
    expect(await screen.findByText("Anna")).toBeInTheDocument();
    expect(screen.queryByText("catalog", { selector: ".tree-row__name" })).not.toBeInTheDocument();
    expect(screen.queryByText("Bert")).not.toBeInTheDocument();

    // Breadcrumb zeigt den Pfad von der echten Wurzel bis zum Fokus-Knoten.
    expect(screen.getByText("catalog", { selector: ".focus-breadcrumb__segment" })).toBeInTheDocument();
    expect(screen.getByText("person", { selector: ".focus-breadcrumb__current" })).toBeInTheDocument();
  });

  it("ist auf dem sichtbaren Wurzelknoten deaktiviert (Vollansicht UND innerhalb einer Fokus-Ansicht)", async () => {
    const user = await openSampleFile();
    fireEvent.contextMenu(screen.getByText("catalog").closest(".tree-row")!);
    expect(screen.getByRole("menuitem", { name: "Fokus ab hier öffnen" })).toBeDisabled();
    fireEvent.keyDown(window, { key: "Escape" });

    fireEvent.contextMenu(screen.getAllByText("person")[0]!.closest(".tree-row")!);
    await user.click(screen.getByRole("menuitem", { name: "Fokus ab hier öffnen" }));
    await screen.findByText("person — sample.xml", { selector: ".tab__label" });

    fireEvent.contextMenu(screen.getByText("person", { selector: ".tree-row__name" }).closest(".tree-row")!);
    expect(screen.getByRole("menuitem", { name: "Fokus ab hier öffnen" })).toBeDisabled();
  });

  it("Bearbeitung im Fokus-Tab wirkt auf dasselbe Dokument (geteilter CommandBus)", async () => {
    const user = await openSampleFile();
    fireEvent.contextMenu(screen.getAllByText("person")[0]!.closest(".tree-row")!);
    await user.click(screen.getByRole("menuitem", { name: "Fokus ab hier öffnen" }));
    await screen.findByText("person — sample.xml", { selector: ".tab__label" });

    await user.dblClick(await screen.findByText("Anna"));
    const input = screen.getByDisplayValue("Anna");
    await user.clear(input);
    await user.type(input, "Annika");
    await user.keyboard("{Enter}");

    // Zurueck zur Vollansicht desselben Dokuments: die Aenderung ist da (kein Klon).
    await user.click(screen.getByText("sample.xml", { selector: ".tab__label" }));
    await user.click(screen.getAllByText("person")[0]!);
    expect(await screen.findByText("Annika")).toBeInTheDocument();
  });

  it("Klick auf die Wurzel im Breadcrumb verlaesst den Fokus (kein Duplikat-Tab)", async () => {
    const user = await openSampleFile();
    fireEvent.contextMenu(screen.getAllByText("person")[0]!.closest(".tree-row")!);
    await user.click(screen.getByRole("menuitem", { name: "Fokus ab hier öffnen" }));
    await screen.findByText("person — sample.xml", { selector: ".tab__label" });

    await user.click(screen.getByText("catalog", { selector: ".focus-breadcrumb__segment" }));

    expect(screen.queryByText("person — sample.xml", { selector: ".tab__label" })).not.toBeInTheDocument();
    expect(await screen.findByText("catalog")).toBeInTheDocument();
    expect(screen.getAllByText("person", { selector: ".tree-row__name" })).toHaveLength(2);
  });

  it("Loeschen des Fokus-Knotens refokussiert automatisch eine Ebene hoeher", async () => {
    const user = await openSampleFile();
    fireEvent.contextMenu(screen.getAllByText("person")[0]!.closest(".tree-row")!);
    await user.click(screen.getByRole("menuitem", { name: "Fokus ab hier öffnen" }));
    await screen.findByText("person — sample.xml", { selector: ".tab__label" });

    await user.click(screen.getByText("person", { selector: ".tree-row__name" }));
    fireEvent.keyDown(window, { key: "Delete" });

    // Fokus-Tab verschmilzt mit dem vorhandenen Vollansicht-Tab (kein Absturz, kein toter Tab).
    expect(screen.queryByText("person — sample.xml", { selector: ".tab__label" })).not.toBeInTheDocument();
    expect(await screen.findByText("catalog")).toBeInTheDocument();
    expect(screen.getAllByText("person")).toHaveLength(1); // nur noch P-2 uebrig
  });
});

describe("Drag&Drop im Baum", () => {
  /** Ein echtes DataTransfer — der Browser weist ein Fake-Objekt in DragEventInit zurueck. */
  function dragPayload() {
    return { dataTransfer: new DataTransfer() };
  }

  /**
   * Y-Koordinate in einer Zeile, als Anteil ihrer TATSAECHLICHEN Hoehe (0 = Oberkante,
   * 1 = Unterkante). Der Test rechnet damit gegen echtes Layout statt gegen einen
   * getBoundingClientRect-Mock — die Drop-Zonen-Geometrie ist genau das, was hier geprueft
   * werden soll.
   */
  function pointInRow(row: HTMLElement, fraction: number): number {
    const rect = row.getBoundingClientRect();
    return rect.top + rect.height * fraction;
  }

  /**
   * Zeilen NUR aus dem Baum. Waehrend eines Drags haengt zusaetzlich der Drag-Ghost
   * (setDragGhost in TreeView.tsx) als Klon der gezogenen Zeile direkt am document.body —
   * eine dokumentweite Abfrage wuerde ihn mitzaehlen.
   */
  function rowsInTree(selector: string): string[] {
    const tree = document.querySelector(".tree-view")!;
    return Array.from(tree.querySelectorAll(selector)).map((el) => el.textContent ?? "");
  }

  it("verschiebt einen Knoten hinter ein Geschwister (Einfuege-Linie 'after')", async () => {
    await openSampleFile();
    const [p1, p2] = screen
      .getAllByText("person", { selector: ".tree-row__name" })
      .map((el) => el.closest(".tree-row")! as HTMLElement);

    fireEvent.dragStart(p1!, dragPayload());
    fireEvent.dragOver(p2!, { clientY: pointInRow(p2!, 0.9), ...dragPayload() }); // unteres Viertel -> "after"
    expect(document.querySelector(".tree-row--drop-after")).not.toBeNull();

    fireEvent.drop(p2!, dragPayload());
    expect(rowsInTree(".tree-row__attrs")).toEqual(['id="P-2"', 'id="P-1"']);

    // Ein Undo-Schritt stellt die alte Reihenfolge wieder her.
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(rowsInTree(".tree-row__attrs")).toEqual(['id="P-1"', 'id="P-2"']);
  });

  it("legt einen Knoten AUF einer Zeile als Kind ab ('into')", async () => {
    await openSampleFile();
    const [p1, p2] = screen
      .getAllByText("person", { selector: ".tree-row__name" })
      .map((el) => el.closest(".tree-row")! as HTMLElement);

    fireEvent.dragStart(p2!, dragPayload());
    fireEvent.dragOver(p1!, { clientY: pointInRow(p1!, 0.5), ...dragPayload() }); // Mitte -> "into"
    expect(document.querySelector(".tree-row--drop-into")).not.toBeNull();

    fireEvent.drop(p1!, dragPayload());
    // P-2 haengt jetzt als drittes Kind unter P-1; P-1 wurde automatisch aufgeklappt.
    expect(await screen.findByText("(3)")).toBeInTheDocument();
    expect(screen.getByText("Anna")).toBeInTheDocument();
  });

  it("verhindert das Ablegen im eigenen Unterbaum", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!); // P-1 aufklappen
    const p1 = screen.getAllByText("person", { selector: ".tree-row__name" })[0]!.closest(".tree-row")!;
    const cityRow = (await screen.findByText("Berlin")).closest(".tree-row")! as HTMLElement;

    fireEvent.dragStart(p1, dragPayload());
    fireEvent.dragOver(cityRow, { clientY: pointInRow(cityRow, 0.5), ...dragPayload() });
    expect(document.querySelector(".tree-row--drop-into")).toBeNull();
    fireEvent.drop(cityRow, dragPayload());
    // Struktur unveraendert: P-1 hat weiterhin 2 Kinder.
    expect(rowsInTree(".tree-row__name").filter((name) => name === "person")).toHaveLength(2);
    expect(screen.getByText("Anna")).toBeInTheDocument();
  });
});

describe("Tabs (mehrere Dokumente)", () => {
  it("oeffnet ein zweites Dokument als weiteren Tab und aktiviert ihn", async () => {
    const user = await openSampleFile();
    expect(screen.getByText("catalog")).toBeInTheDocument();

    vi.mocked(open).mockResolvedValueOnce("/fake/second.xml");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    expect(await screen.findByText("inventory")).toBeInTheDocument();

    // Beide Tabs existieren, das zweite Dokument ist aktiv (Titelleiste zeigt seinen Pfad).
    expect(screen.getByText("sample.xml")).toBeInTheDocument();
    expect(screen.getByText("second.xml")).toBeInTheDocument();
    expect(screen.getByText("/fake/second.xml")).toBeInTheDocument();
  });

  describe("Scrollposition je Tab", () => {
    const row = (count: number, prefix: string): string =>
      `<${prefix}>${Array.from({ length: count }, (_, i) => `<${prefix}-${i}/>`).join("")}</${prefix}>`;
    const LONG: Record<string, string> = { "/fake/lang-a.xml": row(300, "a"), "/fake/lang-b.xml": row(300, "b") };

    const treeElement = () => document.querySelector<HTMLElement>(".tree-view")!;

    async function openLongFiles() {
      const fallback = vi.mocked(invoke).getMockImplementation()!;
      vi.mocked(invoke).mockImplementation(async (cmd, args) => {
        const content = cmd === "read_text_file" ? LONG[(args as { path: string }).path] : undefined;
        return content ? { content, encoding: "UTF-8", mtimeMs: 1000, size: 100 } : fallback(cmd, args);
      });
      const user = userEvent.setup();
      renderApp();
      for (const path of Object.keys(LONG)) {
        vi.mocked(open).mockResolvedValueOnce(path);
        await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
        await screen.findByText(path.split("/").pop()!, { selector: ".tab__label" });
      }
      return user;
    }
    async function scrollTo(top: number, visibleName: string) {
      // Im Testfenster begrenzt nichts die Höhe der App; der Baum wüchse sonst auf volle Länge.
      document.querySelector<HTMLElement>(".tree-pane")!.style.cssText = "flex: none; height: 200px; width: 100%";
      await waitFor(() => expect(treeElement().querySelectorAll(".tree-row").length).toBeLessThan(50));
      treeElement().scrollTop = top;
      expect(await within(treeElement()).findByText(visibleName)).toBeInTheDocument();
    }
    const showTab = (user: ReturnType<typeof userEvent.setup>, name: string) =>
      user.click(screen.getByText(name, { selector: ".tab__label" }));

    it("bleibt beim Wechsel zu einem anderen Tab und zurück erhalten", async () => {
      const user = await openLongFiles();
      await scrollTo(2200, "b-100");
      await showTab(user, "lang-a.xml");
      expect(treeElement().scrollTop).toBe(0); // eigene Position, nicht die des anderen Tabs
      await scrollTo(4400, "a-200");

      await showTab(user, "lang-b.xml");
      expect(treeElement().scrollTop).toBe(2200);
      expect(within(treeElement()).getByText("b-100")).toBeInTheDocument();
      await showTab(user, "lang-a.xml");
      expect(treeElement().scrollTop).toBe(4400);
      expect(within(treeElement()).getByText("a-200")).toBeInTheDocument();
    });

    it("bleibt beim Umschalten auf den Quelltext und zurück erhalten", async () => {
      await openLongFiles();
      await scrollTo(2200, "b-100");
      fireEvent.keyDown(window, { key: "u", ctrlKey: true });
      await screen.findByRole("region", { name: "Quelltext" });
      fireEvent.keyDown(window, { key: "u", ctrlKey: true });
      await waitFor(() => expect(treeElement().scrollTop).toBe(2200));
    });
  });

  describe("Suche je Tab", () => {
    const file = (prefix: string): string =>
      `<${prefix}>${Array.from({ length: 10 }, (_, i) => `<${prefix}item>${i}</${prefix}item>`).join("")}</${prefix}>`;
    const FILES: Record<string, string> = { "/fake/s-a.xml": file("aaa"), "/fake/s-b.xml": file("bbb") };
    const query = () => screen.getByPlaceholderText("Suchbegriff…");
    const count = () => document.querySelector(".search-panel__count")!.textContent;
    const selected = () =>
      [...document.querySelectorAll(".tree-row--selected .tree-row__preview")].map((el) => el.textContent);
    const settle = () => new Promise((resolve) => setTimeout(resolve, 300)); // länger als die Live-Suche wartet

    async function openFiles() {
      const fallback = vi.mocked(invoke).getMockImplementation()!;
      vi.mocked(invoke).mockImplementation(async (cmd, args) => {
        const content = cmd === "read_text_file" ? FILES[(args as { path: string }).path] : undefined;
        return content ? { content, encoding: "UTF-8", mtimeMs: 1000, size: 100 } : fallback(cmd, args);
      });
      const user = userEvent.setup();
      renderApp();
      for (const path of Object.keys(FILES)) {
        vi.mocked(open).mockResolvedValueOnce(path);
        await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
        await screen.findByText(path.split("/").pop()!, { selector: ".tab__label" });
      }
      const showTab = (name: string) => user.click(screen.getByText(name, { selector: ".tab__label" }));
      await showTab("s-a.xml");
      return { user, showTab };
    }
    async function searchThird(user: ReturnType<typeof userEvent.setup>, text: string) {
      fireEvent.keyDown(window, { key: "f", ctrlKey: true });
      await user.type(query(), text);
      await user.keyboard("{Enter}");
      for (const expected of ["2/10", "3/10"]) {
        await settle();
        await user.click(screen.getByRole("button", { name: "Weiter" }));
        await settle();
        expect(count()).toBe(expected);
      }
    }

    it("'Weiter' zählt auch bei langsamem Klicken weiter, statt wieder bei Treffer 1 zu beginnen", async () => {
      const { user } = await openFiles();
      await searchThird(user, "aaaitem");
      expect(selected()).toEqual(["2"]);
    });

    it("Suchbegriff, Trefferposition, Filter und Auswahl sind nach dem Zurückwechseln wieder da", async () => {
      const { user, showTab } = await openFiles();
      await searchThird(user, "aaaitem");
      await user.click(screen.getByRole("checkbox", { name: "Filtern" }));
      await showTab("s-b.xml");
      expect(query()).toHaveValue("");
      expect(screen.getByRole("checkbox", { name: "Filtern" })).not.toBeChecked();
      await user.type(query(), "bbbitem");
      await waitFor(() => expect(count()).toBe("1/10"));

      await showTab("s-a.xml");
      for (const wait of [async () => {}, settle]) {
        await wait();
        expect(query()).toHaveValue("aaaitem");
        expect(count()).toBe("3/10");
        expect(screen.getByRole("checkbox", { name: "Filtern" })).toBeChecked();
        expect(selected()).toEqual(["2"]);
      }
      await showTab("s-b.xml");
      expect(query()).toHaveValue("bbbitem");
    });

    it("sucht nach einer Dokumentänderung neu und bleibt an der Stelle", async () => {
      const { user } = await openFiles();
      await searchThird(user, "aaaitem");
      fireEvent.keyDown(document.body, { key: "Delete" }); // Treffer 3 löschen
      await waitFor(() => expect(count()).toBe("3/9"));
      await user.click(screen.getByRole("button", { name: "Weiter" }));
      expect(selected()).toEqual(["4"]);
    });

    it("bleibt beim Springen im gewählten Unterbaum", async () => {
      const { user } = await openFiles();
      await user.click(screen.getByText("aaa", { selector: ".tree-row__name" }));
      fireEvent.keyDown(window, { key: "f", ctrlKey: true });
      await user.click(screen.getByRole("checkbox", { name: "Nur im ausgewählten Unterbaum" }));
      await user.type(query(), "aaaitem");
      await user.keyboard("{Enter}");
      await settle();
      expect(count()).toBe("1/10");
    });

    it("Schließen der Suche in einem Tab lässt die des anderen bestehen, ohne ihn gefiltert zu lassen", async () => {
      const { user, showTab } = await openFiles();
      fireEvent.keyDown(window, { key: "f", ctrlKey: true });
      await user.click(screen.getByRole("checkbox", { name: "Filtern" }));
      await user.type(query(), "aaaitem");
      await waitFor(() => expect(count()).toBe("1/10"));
      await user.clear(query());
      await user.type(query(), "aaa");
      await user.selectOptions(screen.getByRole("combobox"), "value"); // kein Treffer: Baum leer
      await waitFor(() => expect(document.querySelectorAll(".tree-row")).toHaveLength(0));
      await showTab("s-b.xml");
      await user.click(query());
      await user.keyboard("{Escape}");
      await showTab("s-a.xml");
      expect(document.querySelectorAll(".tree-row").length).toBeGreaterThan(0);
      fireEvent.keyDown(window, { key: "f", ctrlKey: true });
      expect(query()).toHaveValue("aaa");
    });
  });

  it("Klick auf einen Tab wechselt das angezeigte Dokument", async () => {
    const user = await openSampleFile();
    vi.mocked(open).mockResolvedValueOnce("/fake/second.xml");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("inventory");

    await user.click(screen.getByText("sample.xml"));
    expect(await screen.findByText("catalog")).toBeInTheDocument();
    expect(screen.queryByText("inventory")).not.toBeInTheDocument();
  });

  it("öffnet die Tab-Übersicht und aktiviert einen gefilterten Tab", async () => {
    const user = await openSampleFile();
    vi.mocked(open).mockResolvedValueOnce("/fake/second.xml");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("inventory");

    await user.click(screen.getByRole("button", { name: "Geöffnete Tabs, 2" }));
    const query = screen.getByRole("textbox", { name: "Tabs suchen…" });
    await user.type(query, "sample");
    await user.keyboard("{ArrowDown}{Enter}");

    expect(await screen.findByText("catalog")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Geöffnete Tabs, 2" })).not.toBeInTheDocument();
  });

  it("wechselt mit Strg+Tab zum nächsten Tab", async () => {
    const user = await openSampleFile();
    vi.mocked(open).mockResolvedValueOnce("/fake/second.xml");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("inventory");

    fireEvent.keyDown(window, { key: "Tab", ctrlKey: true });
    expect(await screen.findByText("catalog")).toBeInTheDocument();
  });

  it("behaelt den Auf-/Zuklapp-Zustand eines Tabs beim Wechseln und Zurueckkehren bei", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!); // klappt die erste person auf
    await screen.findByText("Berlin");

    vi.mocked(open).mockResolvedValueOnce("/fake/second.xml");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("inventory");

    await user.click(screen.getByText("sample.xml"));
    await screen.findByText("catalog");
    expect(screen.getByText("Berlin")).toBeInTheDocument(); // immer noch aufgeklappt, nicht kollabiert
  });

  it("Tab schliessen entfernt das Dokument und aktiviert den Nachbar-Tab", async () => {
    const user = await openSampleFile();
    vi.mocked(open).mockResolvedValueOnce("/fake/second.xml");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("inventory");

    await user.click(screen.getByTitle("/fake/second.xml").querySelector(".tab__close")!);
    expect(screen.queryByText("second.xml")).not.toBeInTheDocument();
    expect(await screen.findByText("catalog")).toBeInTheDocument();
  });
});

describe("Über Jaxel", () => {
  it("zeigt Titel, Entwickler und einen Versions-Platzhalter (kein echtes Tauri-Fenster im Test)", async () => {
    const user = userEvent.setup();
    renderApp();
    await clickMenuItem(user, "Hilfe", "Über Jaxel");

    expect(screen.getByText("Jaxel", { selector: "h2" })).toBeInTheDocument();
    expect(screen.getByText("Joey Lauterbach")).toBeInTheDocument();
    expect(screen.getByText(/Claude/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Schließen" }));
    expect(screen.queryByText("Joey Lauterbach")).not.toBeInTheDocument();
  });

  it("„Logdatei öffnen“ ruft open_log auf und zeigt den Pfad als Status", async () => {
    const user = userEvent.setup();
    renderApp();
    await clickMenuItem(user, "Hilfe", "Über Jaxel");
    await user.click(screen.getByRole("button", { name: "Logdatei öffnen" }));

    await waitFor(() =>
      expect(vi.mocked(invoke).mock.calls.some(([cmd]) => cmd === "open_log")).toBe(true),
    );
    expect(await screen.findByText("Log geöffnet: /fake/logs/Jaxel.log")).toBeInTheDocument();
  });
});

describe("Absturz- und Fehler-Logging (AP15)", () => {
  function logCallsMatching(predicate: (message: string, level: string) => boolean): boolean {
    return vi.mocked(invoke).mock.calls.some(([cmd, args]) => {
      if (cmd !== "log_frontend") return false;
      const { level, message } = args as { level?: string; message?: string };
      return predicate(message ?? "", level ?? "");
    });
  }

  it("globaler window-error-Handler meldet Fehler per log_frontend", async () => {
    renderApp();
    fireEvent(window, new ErrorEvent("error", { message: "Kaputt", error: new Error("Kaputt") }));
    await waitFor(() =>
      expect(logCallsMatching((message, level) => level === "error" && message.startsWith("[onerror]"))).toBe(true),
    );
  });

  it("unhandledrejection wird per log_frontend gemeldet", async () => {
    renderApp();
    const rejectionEvent = new Event("unhandledrejection");
    Object.defineProperty(rejectionEvent, "reason", { value: new Error("Async kaputt"), configurable: true });
    fireEvent(window, rejectionEvent);
    await waitFor(() =>
      expect(logCallsMatching((message) => message.startsWith("[unhandledrejection]"))).toBe(true),
    );
  });

  it("Fehlerbanner wird zusätzlich per log_frontend geloggt", async () => {
    vi.mocked(open).mockRejectedValueOnce(new Error("Dialog-Fehler"));
    const user = userEvent.setup();
    renderApp();
    const openButtons = screen.getAllByRole("button", { name: "Datei öffnen…" });
    await user.click(openButtons[0]!);
    await screen.findByText("Dialog-Fehler");
    await waitFor(() => expect(logCallsMatching((message) => message === "[banner] Dialog-Fehler")).toBe(true));
  });

  it("Breadcrumb: Datei öffnen loggt nur den Pfad", async () => {
    await openSampleFile();
    await waitFor(() =>
      expect(
        logCallsMatching(
          (message, level) => level === "info" && message === "[breadcrumb] Datei geöffnet: /fake/sample.xml",
        ),
      ).toBe(true),
    );
  });

  it("ErrorBoundary zeigt eine Fehlerseite statt eines Weißbilds und loggt", async () => {
    function ThrowingChild(): React.ReactElement {
      throw new Error("Render kaputt");
    }
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <I18nProvider>
        <ErrorBoundary>
          <ThrowingChild />
        </ErrorBoundary>
      </I18nProvider>,
    );
    expect(await screen.findByText("Etwas ist schiefgelaufen")).toBeInTheDocument();
    await waitFor(() => expect(logCallsMatching((message) => message.startsWith("[errorboundary]"))).toBe(true));
    consoleError.mockRestore();
  });

  it("ein fehlschlagender log_frontend-Aufruf stört die App nicht (Story 15)", async () => {
    vi.mocked(invoke).mockImplementation(async (cmd: unknown, args?: unknown) => {
      if (cmd === "log_frontend") throw new Error("Backend nicht erreichbar");
      if (cmd === "take_pending_open_paths") return [];
      if (cmd === "read_text_file") {
        const path = (args as { path?: string } | undefined)?.path ?? "/fake/sample.xml";
        return { content: FILES[path] ?? SAMPLE_XML, encoding: "UTF-8", mtimeMs: 1000, size: 100 };
      }
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });
    await openSampleFile();
    expect(screen.getByText("catalog")).toBeInTheDocument();
  });
});

describe("Schwebende Status- und Fehlermeldungen", () => {
  it("zeigt den Fallback auf AppData an, wenn das portable Verzeichnis nicht beschreibbar ist", async () => {
    vi.mocked(invoke).mockResolvedValueOnce("/fake/portable");
    renderApp();

    expect(
      await screen.findByText(/Das portable Verzeichnis „\/fake\/portable“ ist nicht beschreibbar/),
    ).toBeInTheDocument();
  });

  it("stapelt Fehler und Status neueste zuerst und lässt beide getrennt schließen", async () => {
    const user = await openSampleFile();
    stubClipboard();
    vi.mocked(open).mockRejectedValueOnce(new Error("Dialog-Fehler"));
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    expect(await screen.findByText("Dialog-Fehler")).toBeInTheDocument();

    await user.click(screen.getAllByText("person")[0]!);
    await clickMenuItem(user, "Bearbeiten", "Pfad kopieren");
    expect(await screen.findByText("Pfad kopiert")).toBeInTheDocument();

    const viewport = document.querySelector(".toast-viewport")!;
    expect(viewport).toBeInTheDocument();
    expect(Array.from(viewport.querySelectorAll(".toast__message"), (node) => node.textContent)).toEqual([
      "Pfad kopiert",
      "Dialog-Fehler",
    ]);
    expect(document.querySelector(".app-error")).not.toBeInTheDocument();
    expect(document.querySelector(".app-status")).not.toBeInTheDocument();

    const toasts = viewport.querySelectorAll<HTMLElement>(".toast");
    await user.click(within(toasts[0]!).getByRole("button", { name: "Meldung schließen" }));
    expect(screen.queryByText("Pfad kopiert")).not.toBeInTheDocument();
    expect(screen.getByText("Dialog-Fehler")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Meldung schließen" }));
    expect(screen.queryByText("Dialog-Fehler")).not.toBeInTheDocument();
  });
});

describe("Einstellungen", () => {
  it("oeffnet den Dialog, wechselt das Theme und persistiert es", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    expect(screen.getByText("Einstellungen", { selector: "h2" })).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBeUndefined(); // hell = Default, kein Attribut

    await user.click(screen.getByRole("radio", { name: "Dunkel" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(JSON.parse(localStorage.getItem("jaxel.settings")!)).toMatchObject({ theme: "dark" });

    await user.click(screen.getByRole("button", { name: "Schließen" }));
    expect(screen.queryByText("Einstellungen", { selector: "h2" })).not.toBeInTheDocument();
  });

  it("stellt die Einrückung ein (Standard 2, 1–8 Leerzeichen oder Tabulator), persistiert sie und erklärt den Vorrang", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    await user.click(screen.getByRole("tab", { name: "Speichern" }));
    const select = screen.getByRole("combobox", { name: "Einrückung" }) as HTMLSelectElement;
    expect(select.value).toBe("2");
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      "1 Leerzeichen", "2 Leerzeichen", "3 Leerzeichen", "4 Leerzeichen", "5 Leerzeichen",
      "6 Leerzeichen", "7 Leerzeichen", "8 Leerzeichen", "Tabulator",
    ]);
    expect(screen.getByText(/erkannte Einrückung hat Vorrang/i)).toBeInTheDocument();

    await user.selectOptions(select, "4");
    expect(JSON.parse(localStorage.getItem("jaxel.settings")!)).toMatchObject({ indent: 4 });
    await user.selectOptions(select, "tab");
    expect(JSON.parse(localStorage.getItem("jaxel.settings")!)).toMatchObject({ indent: "tab" });
  });

  it("verwirft eine ungültige gespeicherte Einrückung zugunsten des Standards", async () => {
    localStorage.setItem("jaxel.settings", JSON.stringify({ indent: 99 }));
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    await user.click(screen.getByRole("tab", { name: "Speichern" }));
    expect((screen.getByRole("combobox", { name: "Einrückung" }) as HTMLSelectElement).value).toBe("2");
  });

  it.each([
    ["Nordlicht", "nordlicht"],
    ["Tanne", "tanne"],
    ["Terrakotta", "terrakotta"],
    ["Kobalt", "kobalt"],
    ["Kontrast", "kontrast"],
  ])("Theme '%s' setzt data-theme='%s' und persistiert es", async (label, slug) => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    await user.click(screen.getByRole("radio", { name: label }));
    expect(document.documentElement.dataset.theme).toBe(slug);
    expect(JSON.parse(localStorage.getItem("jaxel.settings")!)).toMatchObject({ theme: slug });

    // Zurück zu "Hell" entfernt das Attribut wieder (Hell ist der CSS-Default ohne Attribut).
    await user.click(screen.getByRole("radio", { name: "Hell" }));
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it("die 'eigene Fenster'-Option ist sichtbar, aber deaktiviert", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    await user.click(screen.getByRole("tab", { name: "Dateien & Start" }));
    const windowsOption = screen.getByRole("radio", { name: /Als eigene Fenster/ });
    expect(windowsOption).toBeDisabled();
  });

  it("die Filter-Unterbaum-Option wird persistiert", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    await user.click(screen.getByRole("tab", { name: "Suche" }));
    await user.click(screen.getByRole("checkbox", { name: /Unterbaum/ }));
    expect(JSON.parse(localStorage.getItem("jaxel.settings")!)).toMatchObject({
      filterIncludesSubtree: true,
    });
  });

  it("begrenzt die Liste zuletzt geöffneter Dateien und leert sie bei 0", async () => {
    localStorage.setItem("jaxel.recentFiles", JSON.stringify(["/fake/one.xml", "/fake/two.xml"]));
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    await user.click(screen.getByRole("tab", { name: "Dateien & Start" }));
    const limit = screen.getByRole("spinbutton", { name: /Anzahl zuletzt geöffneter Dateien/ });
    await user.clear(limit);
    await user.type(limit, "0");
    expect(localStorage.getItem("jaxel.recentFiles")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Schließen" }));
    expect(screen.queryByText("Zuletzt geöffnet")).not.toBeInTheDocument();
  });
});

describe("Baum-Änderungsmarker (Settings: default aus)", () => {
  async function enableChangeMarkers(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    await user.click(screen.getByRole("tab", { name: "Baum" }));
    await user.click(screen.getByRole("checkbox", { name: /Geänderte, neue und gelöschte Knoten/ }));
    await user.click(screen.getByRole("button", { name: "Schließen" }));
  }

  it("zeigt standardmäßig keine Marker an, auch nach einer Bearbeitung", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!);
    const cityValue = await screen.findByText("Berlin");
    await user.dblClick(cityValue);
    const input = screen.getByDisplayValue("Berlin");
    await user.clear(input);
    await user.type(input, "München");
    await user.keyboard("{Enter}");
    await findTreeText("München");

    expect(document.querySelector(".tree-row__change-marker")).not.toBeInTheDocument();
  });

  it("markiert einen geänderten Knoten und lässt es nach dem Speichern wieder verschwinden", async () => {
    const user = await openSampleFile();
    await enableChangeMarkers(user);

    await user.click(screen.getAllByText("person")[0]!);
    const cityValue = await screen.findByText("Berlin");
    await user.dblClick(cityValue);
    const input = screen.getByDisplayValue("Berlin");
    await user.clear(input);
    await user.type(input, "München");
    await user.keyboard("{Enter}");
    await findTreeText("München");

    const cityRow = screen.getByText("city", { selector: ".tree-row__name" }).closest(".tree-row")!;
    expect(cityRow.querySelector(".tree-row__change-marker--modified")).toBeInTheDocument();

    await user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(cityRow.querySelector(".tree-row__change-marker")).not.toBeInTheDocument());
  });

  it("markiert einen neu eingefügten Knoten als 'neu'", async () => {
    const user = await openSampleFile();
    await enableChangeMarkers(user);

    await user.click(screen.getByText("catalog"));
    await clickMenuItem(user, "Bearbeiten", "Kind hinzufügen Strg+Shift++");
    const input = screen.getByDisplayValue("node");
    await user.clear(input);
    await user.type(input, "extra");
    await user.keyboard("{Enter}");
    const created = await screen.findByText("extra", { selector: ".tree-row__name" });

    expect(created.closest(".tree-row")!.querySelector(".tree-row__change-marker--added")).toBeInTheDocument();
  });

  it("zeigt einen gelöschten Knoten als durchgestrichene Tombstone-Zeile", async () => {
    const user = await openSampleFile();
    await enableChangeMarkers(user);

    await user.click(screen.getAllByText("person")[0]!);
    const cityValue = await screen.findByText("Berlin");
    await user.click(cityValue.closest(".tree-row")!);
    await clickMenuItem(user, "Bearbeiten", "Löschen Entf");

    const tombstone = await screen.findByText("city", { selector: ".tree-row--tombstone .tree-row__name" });
    expect(tombstone.closest(".tree-row--tombstone")).toBeInTheDocument();
  });
});

describe("Quelltextansicht", () => {
  const sourceLines = (): string[] =>
    Array.from(document.querySelectorAll<HTMLElement>(".source-row .source-row__text")).map((el) => el.textContent ?? "");

  it("Strg+U schaltet zwischen Baum und Quelltext um", async () => {
    await openSampleFile();
    fireEvent.keyDown(window, { key: "u", ctrlKey: true });

    await screen.findByRole("region", { name: "Quelltext" });
    expect(sourceLines()[1]).toBe("<catalog>");
    expect(sourceLines()[3]).toBe("    <name>Anna</name>");
    expect(document.querySelector(".tree-row")).toBeNull();

    fireEvent.keyDown(window, { key: "u", ctrlKey: true });
    expect(await screen.findByText("catalog", { selector: ".tree-row__name" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Quelltext" })).not.toBeInTheDocument();
  });

  it("springt zur Zeile des im Baum ausgewählten Knotens", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[1]!);
    await user.click(screen.getByRole("menuitem", { name: "Ansicht" }));
    await user.click(screen.getByRole("menuitem", { name: /Quelltext anzeigen/ }));

    await screen.findByRole("region", { name: "Quelltext" });
    expect(document.querySelector(".source-row--target")?.getAttribute("data-line")).toBe("7");
  });

  it("zeigt den aktuellen, noch nicht gespeicherten Stand und folgt Rückgängig", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!);
    fireEvent.keyDown(window, { key: "d", ctrlKey: true }); // duplizieren
    fireEvent.keyDown(window, { key: "u", ctrlKey: true });
    await screen.findByRole("region", { name: "Quelltext" });
    await waitFor(() => expect(sourceLines().filter((line) => line.includes('id="P-1"'))).toHaveLength(2));

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    await waitFor(() => expect(sourceLines().filter((line) => line.includes('id="P-1"'))).toHaveLength(1));
  });

  it("sperrt Baumaktionen, solange der Quelltext angezeigt wird", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!);
    fireEvent.keyDown(window, { key: "u", ctrlKey: true });
    await screen.findByRole("region", { name: "Quelltext" });

    fireEvent.keyDown(window, { key: "Delete" });
    await user.click(screen.getByRole("menuitem", { name: "Bearbeiten" }));
    expect(screen.getByRole("menuitem", { name: /Löschen/ })).toBeDisabled();
    await user.keyboard("{Escape}");

    fireEvent.keyDown(window, { key: "u", ctrlKey: true });
    expect(await screen.findAllByText("person", { selector: ".tree-row__name" })).toHaveLength(2);
  });
});

describe("Neu aus Zwischenablage", () => {
  /** Outside a Tauri window the plugin cannot run and host.readClipboardText falls back to the
   * WebView's clipboard — stubbed here. Call after userEvent.setup() (see stubClipboard). */
  function clipboardHolds(text: string): void {
    stubClipboard();
    readText.mockResolvedValue(text);
  }

  it("öffnet XML aus der Zwischenablage über den Startscreen als ungespeichertes Dokument", async () => {
    const user = userEvent.setup();
    renderApp();
    clipboardHolds('<?xml version="1.0"?>\n<auftrag><nr>7</nr></auftrag>');
    await user.click(screen.getByRole("button", { name: "Aus Zwischenablage" }));

    const tab = (await screen.findByText("Unbenannt-1", { selector: ".tab__label" })).closest(".tab");
    expect(screen.getByText("auftrag", { selector: ".tree-row__name" })).toBeInTheDocument();
    expect(tab).toHaveClass("tab--dirty");
  });

  it("Strg+V ohne offenes Dokument öffnet JSON aus der Zwischenablage", async () => {
    clipboardHolds('{"kunde": "Anna", "nr": 7}');
    renderApp();
    fireEvent.keyDown(window, { key: "v", ctrlKey: true });
    expect(await screen.findByText("kunde", { selector: ".tree-row__name" })).toBeInTheDocument();
  });

  it("Strg+Shift+V öffnet auch bei offenem Dokument einen neuen Tab", async () => {
    await openSampleFile();
    clipboardHolds("<neu/>");
    fireEvent.keyDown(window, { key: "V", ctrlKey: true, shiftKey: true });
    expect(await screen.findByText("Unbenannt-1", { selector: ".tab__label" })).toBeInTheDocument();
    expect(screen.getByText("sample.xml", { selector: ".tab__label" })).toBeInTheDocument();
  });

  it("meldet Text, der weder XML noch JSON ist, und öffnet nichts", async () => {
    const user = userEvent.setup();
    renderApp();
    clipboardHolds("Hallo Welt");
    await user.click(screen.getByRole("button", { name: "Aus Zwischenablage" }));
    expect(await screen.findByText("Die Zwischenablage enthält kein XML oder JSON.")).toBeInTheDocument();
    expect(screen.queryByText("Unbenannt-1", { selector: ".tab__label" })).not.toBeInTheDocument();
  });

  it("meldet kaputtes XML mit dem Hinweis des Parsers", async () => {
    const user = userEvent.setup();
    renderApp();
    clipboardHolds("<a><b></a>");
    await user.click(screen.getByRole("button", { name: "Aus Zwischenablage" }));
    expect(await screen.findByText(/^Die Zwischenablage enthält kein gültiges XML\/JSON: /)).toBeInTheDocument();
  });
});

describe("Neues Dokument anlegen", () => {
  it("legt ein neues XML-Dokument mit leerem <root> an und nennt den Tab 'Unbenannt-1'", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getAllByRole("button", { name: "Neues Dokument" })[0]!);
    await user.click(screen.getByRole("button", { name: "XML" }));

    expect(await screen.findByText("Unbenannt-1", { selector: ".tab__label" })).toBeInTheDocument();
    expect(screen.getByText("root", { selector: ".tree-row__name" })).toBeInTheDocument();
  });

  it("zeigt ein neues Dokument auf Englisch als 'Untitled-1'", async () => {
    localStorage.setItem("jaxel.locale", "en");
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getAllByRole("button", { name: "New document" })[0]!);
    await user.click(screen.getByRole("button", { name: "XML" }));

    expect(await screen.findByText("Untitled-1", { selector: ".tab__label" })).toBeInTheDocument();
  });

  it("Klick auf die freie Fläche der Tab-Leiste öffnet den Formatwahl-Dialog", async () => {
    const user = await openSampleFile();
    const tabBar = document.querySelector(".tab-bar")!;
    await user.click(tabBar as HTMLElement);

    expect(await screen.findByRole("button", { name: "XML" })).toBeInTheDocument();
  });

  it("Klick auf einen Tab selbst öffnet den Formatwahl-Dialog NICHT", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByText("sample.xml", { selector: ".tab__label" }));

    expect(screen.queryByRole("button", { name: "XML" })).not.toBeInTheDocument();
  });

  it("„Speichern unter“ eines unbenannten Dokuments behält aufgeklappte Knoten", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getAllByRole("button", { name: "Neues Dokument" })[0]!);
    await user.click(screen.getByRole("button", { name: "XML" }));
    await screen.findByText("Unbenannt-1", { selector: ".tab__label" });
    await user.click(screen.getByText("root", { selector: ".tree-row__name" }).closest(".tree-row")!);
    fireEvent.keyDown(window, { key: "+", ctrlKey: true, shiftKey: true }); // Kind
    await user.keyboard("{Escape}");
    await user.click(screen.getByText("node", { selector: ".tree-row__name" }).closest(".tree-row")!);
    fireEvent.keyDown(window, { key: "+", ctrlKey: true, shiftKey: true }); // Enkel, Kind aufgeklappt
    await user.keyboard("{Escape}");
    expect(screen.getAllByText("node", { selector: ".tree-row__name" })).toHaveLength(2);

    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "take_pending_open_paths") return [];
      if (cmd === "write_text_file") return { mtimeMs: 1000, size: 100 };
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });
    vi.mocked(save).mockResolvedValue("/fake/neu.xml");
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    expect(await screen.findByText("neu.xml", { selector: ".tab__label" })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(screen.getAllByText("node", { selector: ".tree-row__name" })).toHaveLength(2);
  });

  it("legt ein neues JSON-Dokument an ($root, da leeres Objekt)", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getAllByRole("button", { name: "Neues Dokument" })[0]!);
    await user.click(screen.getByRole("button", { name: "JSON" }));

    expect(await screen.findByText("$root", { selector: ".tree-row__name" })).toBeInTheDocument();
  });

  it("Strg+S bei einem unbenannten Dokument oeffnet 'Speichern unter' und schluesselt den Tab um", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getAllByRole("button", { name: "Neues Dokument" })[0]!);
    await user.click(screen.getByRole("button", { name: "XML" }));
    await screen.findByText("Unbenannt-1", { selector: ".tab__label" });

    vi.mocked(save).mockResolvedValue("/fake/neu.xml");
    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "take_pending_open_paths") return [];
      if (cmd === "write_text_file") return { mtimeMs: 1000, size: 100 };
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });

    await user.keyboard("{Control>}s{/Control}");

    expect(await screen.findByText("neu.xml", { selector: ".tab__label" })).toBeInTheDocument();
    expect(vi.mocked(invoke)).toHaveBeenCalledWith(
      "write_text_file",
      expect.objectContaining({ path: "/fake/neu.xml" }),
    );
  });

  it("Abbrechen im Speichern-unter-Dialog laesst das unbenannte Dokument unveraendert", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getAllByRole("button", { name: "Neues Dokument" })[0]!);
    await user.click(screen.getByRole("button", { name: "XML" }));
    await screen.findByText("Unbenannt-1", { selector: ".tab__label" });

    vi.mocked(save).mockResolvedValue(null); // Nutzer bricht den Dialog ab

    await user.keyboard("{Control>}s{/Control}");

    expect(screen.getByText("Unbenannt-1", { selector: ".tab__label" })).toBeInTheDocument();
  });
});

describe("XML/JSON-Konvertierung über Speichern unter", () => {
  /** The content handed to write_text_file by the last call, or null if nothing was written. */
  function writtenContent(): string | null {
    const call = vi
      .mocked(invoke)
      .mock.calls.filter(([cmd]) => cmd === "write_text_file")
      .at(-1);
    return call ? ((call[1] as { content: string }).content ?? null) : null;
  }

  async function openJsonFile(path: string, rootLabel: string) {
    const user = userEvent.setup();
    renderApp();
    vi.mocked(open).mockResolvedValueOnce(path);
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText(rootLabel);
    return user;
  }

  it("fragt nach, bevor eine XML-Datei als JSON geschrieben wird", async () => {
    const user = await openSampleFile();
    vi.mocked(save).mockResolvedValue("/fake/sample.json");

    await user.keyboard("{Control>}{Shift>}s{/Shift}{/Control}");

    expect(await screen.findByText("Nach JSON konvertieren?")).toBeInTheDocument();
    // Erst nach der Bestätigung darf etwas auf die Platte gehen.
    expect(writtenContent()).toBeNull();
  });

  it("schreibt nach der Bestätigung JSON mit Attributen als @-Eigenschaften", async () => {
    const user = await openSampleFile();
    vi.mocked(save).mockResolvedValue("/fake/sample.json");
    await user.keyboard("{Control>}{Shift>}s{/Shift}{/Control}");
    await screen.findByText("Nach JSON konvertieren?");

    await user.click(screen.getByRole("button", { name: "Konvertieren" }));

    await waitFor(() => expect(writtenContent()).not.toBeNull());
    const written = writtenContent()!;
    expect(written).toContain('"@id": "P-1"');
    expect(written).toContain('"name": "Anna"');
    expect(vi.mocked(invoke)).toHaveBeenCalledWith(
      "write_text_file",
      expect.objectContaining({ path: "/fake/sample.json" }),
    );
  });

  it("macht das offene Tab danach wirklich zu einem JSON-Dokument", async () => {
    const user = await openSampleFile();
    vi.mocked(save).mockResolvedValue("/fake/sample.json");
    await user.keyboard("{Control>}{Shift>}s{/Shift}{/Control}");
    await screen.findByText("Nach JSON konvertieren?");
    await user.click(screen.getByRole("button", { name: "Konvertieren" }));

    expect(await screen.findByText("sample.json", { selector: ".tab__label" })).toBeInTheDocument();
    // Das Attribut ist im neu geparsten Baum ein @-Knoten, kein XML-Attribut mehr.
    await user.click(screen.getAllByText("person")[0]!);
    expect(await screen.findByText("@id")).toBeInTheDocument();
  });

  it("schreibt nichts, wenn die Konvertierung abgebrochen wird", async () => {
    const user = await openSampleFile();
    vi.mocked(save).mockResolvedValue("/fake/sample.json");
    await user.keyboard("{Control>}{Shift>}s{/Shift}{/Control}");
    await screen.findByText("Nach JSON konvertieren?");

    await user.click(screen.getByRole("button", { name: "Abbrechen" }));

    await waitFor(() => expect(screen.queryByText("Nach JSON konvertieren?")).not.toBeInTheDocument());
    expect(writtenContent()).toBeNull();
    expect(screen.getByText("sample.xml", { selector: ".tab__label" })).toBeInTheDocument();
  });

  it("fragt nicht nach, wenn die Endung das Format nicht wechselt", async () => {
    const user = await openSampleFile();
    vi.mocked(save).mockResolvedValue("/fake/kopie.xml");

    await user.keyboard("{Control>}{Shift>}s{/Shift}{/Control}");

    await waitFor(() => expect(writtenContent()).not.toBeNull());
    expect(screen.queryByText("Nach JSON konvertieren?")).not.toBeInTheDocument();
    expect(writtenContent()).toContain("<catalog>");
  });

  it("konvertiert auch in die Gegenrichtung, von JSON nach XML", async () => {
    const user = await openJsonFile("/fake/sample.json", "catalog");
    vi.mocked(save).mockResolvedValue("/fake/sample.xml");
    await user.keyboard("{Control>}{Shift>}s{/Shift}{/Control}");
    await screen.findByText("Nach XML konvertieren?");

    await user.click(screen.getByRole("button", { name: "Konvertieren" }));

    await waitFor(() => expect(writtenContent()).not.toBeNull());
    expect(writtenContent()).toContain("<name>Anna</name>");
    expect(writtenContent()).toContain('<?xml version="1.0"');
  });

  it("bricht mit Fehlermeldung ab, wenn ein JSON-Schlüssel kein XML-Name sein kann", async () => {
    const user = await openJsonFile("/fake/berichte.json", "berichte");
    vi.mocked(save).mockResolvedValue("/fake/berichte.xml");
    await user.keyboard("{Control>}{Shift>}s{/Shift}{/Control}");
    await screen.findByText("Nach XML konvertieren?");

    await user.click(screen.getByRole("button", { name: "Konvertieren" }));

    // Auf den Toast eingegrenzt: "1. Quartal" steht auch als Knotenname im Baum.
    expect(await screen.findByText(/1\. Quartal/, { selector: ".toast__message" })).toBeInTheDocument();
    expect(writtenContent()).toBeNull();
    // Das Dokument bleibt unangetastet JSON.
    expect(screen.getByText("berichte.json", { selector: ".tab__label" })).toBeInTheDocument();
  });
});

describe("Tab-Dirty-Anzeige (Punkt bei ungespeicherten Änderungen)", () => {
  function sampleTab(): HTMLElement {
    return screen.getByText("sample.xml", { selector: ".tab__label" }).closest(".tab")!;
  }

  it("markiert den Tab nach einer Bearbeitung als dirty und wieder als sauber nach dem Speichern", async () => {
    const user = await openSampleFile();
    expect(sampleTab()).not.toHaveClass("tab--dirty");

    await user.click(screen.getAllByText("person")[0]!);
    const cityValue = await screen.findByText("Berlin");
    await user.dblClick(cityValue);
    const input = screen.getByDisplayValue("Berlin");
    await user.clear(input);
    await user.type(input, "München");
    await user.keyboard("{Enter}");
    await findTreeText("München");

    expect(sampleTab()).toHaveClass("tab--dirty");

    await user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(sampleTab()).not.toHaveClass("tab--dirty"));
  });

  it("wird nach dem Speichern wieder sauber, sobald Strg+Z exakt zur Speicher-Baseline zurückgeht", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!);
    const cityValue = await screen.findByText("Berlin");
    await user.dblClick(cityValue);
    const input = screen.getByDisplayValue("Berlin");
    await user.clear(input);
    await user.type(input, "München");
    await user.keyboard("{Enter}");
    await findTreeText("München");

    await user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(sampleTab()).not.toHaveClass("tab--dirty"));

    const munich = await findTreeText("München");
    await user.dblClick(munich);
    const input2 = screen.getByDisplayValue("München");
    await user.clear(input2);
    await user.type(input2, "Köln");
    await user.keyboard("{Enter}");
    await findTreeText("Köln");
    expect(sampleTab()).toHaveClass("tab--dirty");

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    await findTreeText("München");
    expect(sampleTab()).not.toHaveClass("tab--dirty");
  });

  it("zweites Speichern nach Bearbeitung eines ANDEREN Elements erzeugt kein kaputtes XML (Regression: Byte-Offsets nach dem Speichern)", async () => {
    const user = await openSampleFile();

    // Erste Bearbeitung: Annas Stadt aendern, speichern.
    await user.click(screen.getAllByText("person")[0]!);
    const cityValue = await screen.findByText("Berlin");
    await user.dblClick(cityValue);
    const cityInput = screen.getByDisplayValue("Berlin");
    await user.clear(cityInput);
    await user.type(cityInput, "München");
    await user.keyboard("{Enter}");
    await findTreeText("München");
    await user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(sampleTab()).not.toHaveClass("tab--dirty"));

    // Zweite Bearbeitung: ein ANDERES, bislang unberuehrtes Element (Berts Name), erneut speichern.
    await user.click(screen.getAllByText("person")[1]!);
    const bertValue = await screen.findByText("Bert");
    await user.dblClick(bertValue);
    const nameInput = screen.getByDisplayValue("Bert");
    await user.clear(nameInput);
    await user.type(nameInput, "Bertram");
    await user.keyboard("{Enter}");
    await findTreeText("Bertram");
    await user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(sampleTab()).not.toHaveClass("tab--dirty"));

    const writes = vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "write_text_file");
    expect(writes).toHaveLength(2);
    const secondContent = (writes[1]![1] as { content: string }).content;

    // Beide Bearbeitungen enthalten, der unberuehrte Nachbar ("Hamburg") unversehrt erhalten,
    // und die Datei bleibt gueltiges XML (statt kaputt durch veraltete Byte-Offsets).
    expect(secondContent).toContain("München");
    expect(secondContent).toContain("Bertram");
    expect(secondContent).toContain("Hamburg");
    expect(() => parseXml(secondContent)).not.toThrow();
  });

  it("Bearbeiten, speichern, Strg+Z, erneut speichern schreibt wieder den URSPRUNGSWERT (Regression: Save-Epoche)", async () => {
    const user = await openSampleFile();

    await user.click(screen.getAllByText("person")[0]!);
    const cityValue = await screen.findByText("Berlin");
    await user.dblClick(cityValue);
    const cityInput = screen.getByDisplayValue("Berlin");
    await user.clear(cityInput);
    await user.type(cityInput, "München");
    await user.keyboard("{Enter}");
    await findTreeText("München");
    await user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(sampleTab()).not.toHaveClass("tab--dirty"));

    fireEvent.keyDown(window, { key: "z", ctrlKey: true }); // Strg+Z
    await findTreeText("Berlin");
    await user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(sampleTab()).not.toHaveClass("tab--dirty"));

    const writes = vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "write_text_file");
    expect(writes).toHaveLength(2);
    const secondContent = (writes[1]![1] as { content: string }).content;

    expect(secondContent).toContain("Berlin");
    expect(secondContent).not.toContain("München");
    expect(() => parseXml(secondContent)).not.toThrow();
  });
});

describe("Externe Dateiänderungen (Reload bei Fenster-Fokus)", () => {
  it("zeigt den Reload-Dialog, wenn sich mtime/Größe seit dem Laden geändert haben", async () => {
    await openSampleFile();
    vi.mocked(invoke).mockImplementation(async (cmd: unknown, args?: unknown) => {
      if (cmd === "stat_file") return { mtimeMs: 2000, size: 999 };
      if (cmd === "read_text_file") {
        const path = (args as { path?: string } | undefined)?.path ?? "/fake/sample.xml";
        return { content: FILES[path] ?? SAMPLE_XML, encoding: "UTF-8", mtimeMs: 2000, size: 999 };
      }
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });

    fireEvent(window, new Event("focus"));

    expect(await screen.findByText("Datei wurde extern geändert")).toBeInTheDocument();
    expect(screen.getByText(/wurde von einem anderen Programm geändert\. Jetzt neu laden\?/)).toBeInTheDocument();
  });

  it("Tastenkürzel wirken nicht hinter dem Reload-Dialog (Strg+S überschreibt die externe Version nicht)", async () => {
    await openSampleFile();
    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "stat_file") return { mtimeMs: 2000, size: 999 };
      if (cmd === "write_text_file") return { mtimeMs: 3000, size: 100 };
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });
    fireEvent(window, new Event("focus"));
    expect(await screen.findByText("Datei wurde extern geändert")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    fireEvent.keyDown(window, { key: "Delete" });
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(vi.mocked(invoke).mock.calls.some(([cmd]) => cmd === "write_text_file")).toBe(false);
    expect(screen.getAllByText("person", { selector: ".tree-row__name" })).toHaveLength(2);
  });

  it("der Reload-Dialog legt sich nicht über den Konvertieren-Dialog", async () => {
    const user = await openSampleFile();
    vi.mocked(save).mockResolvedValue("/fake/sample.json");
    await user.keyboard("{Control>}{Shift>}s{/Shift}{/Control}");
    expect(await screen.findByText("Nach JSON konvertieren?")).toBeInTheDocument();

    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "stat_file") return { mtimeMs: 2000, size: 999 };
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });
    fireEvent(window, new Event("focus"));
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(screen.queryByText("Datei wurde extern geändert")).not.toBeInTheDocument();
    expect(screen.getByText("Nach JSON konvertieren?")).toBeInTheDocument();
  });

  it("Neuladen bei aktivem Fokus-Tab erhält auch die Ansicht der Vollansicht", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!); // P-1 in der Vollansicht aufklappen
    expect(await screen.findByText("Anna")).toBeInTheDocument();
    fireEvent.contextMenu(screen.getAllByText("person")[1]!.closest(".tree-row")!);
    await user.click(screen.getByRole("menuitem", { name: "Fokus ab hier öffnen" }));
    await screen.findByText("person — sample.xml", { selector: ".tab__label" });

    vi.mocked(invoke).mockImplementation(async (cmd: unknown, args?: unknown) => {
      if (cmd === "stat_file") return { mtimeMs: 2000, size: 999 };
      if (cmd === "read_text_file") {
        const path = (args as { path?: string } | undefined)?.path ?? "/fake/sample.xml";
        return { content: FILES[path] ?? SAMPLE_XML, encoding: "UTF-8", mtimeMs: 2000, size: 999 };
      }
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });
    fireEvent(window, new Event("focus"));
    await user.click(await screen.findByRole("button", { name: "Neu laden" }));
    await screen.findByText(/wurde neu geladen/);

    await user.click(screen.getByText("sample.xml", { selector: ".tab__label" }));
    expect(await screen.findByText("Anna")).toBeInTheDocument();
  });

  it("'Neu laden' einer inzwischen kaputten Datei meldet den Fehler", async () => {
    const user = await openSampleFile();
    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "stat_file") return { mtimeMs: 2000, size: 999 };
      if (cmd === "read_text_file") return { content: "<catalog><kaputt>", encoding: "UTF-8", mtimeMs: 2000, size: 999 };
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });
    fireEvent(window, new Event("focus"));
    await user.click(await screen.findByRole("button", { name: "Neu laden" }));

    expect(await screen.findByText(/„sample.xml“ konnte nicht neu geladen werden/)).toBeInTheDocument();
    expect(screen.getByText("catalog")).toBeInTheDocument(); // alter Stand bleibt
  });

  it("eine hinter dem Schließen-Dialog vorgemerkte Reload-Frage verfällt mit dem Dokument", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByText("catalog"));
    fireEvent.keyDown(window, { key: "+", ctrlKey: true }); // dirty
    await user.keyboard("{Escape}");
    await user.click(screen.getByTitle("Tab schließen"));
    await screen.findByText("Ungespeicherte Änderungen");
    vi.mocked(invoke).mockImplementation(async (cmd: unknown, args?: unknown) => {
      if (cmd === "stat_file") return { mtimeMs: 2000, size: 999 };
      if (cmd === "read_text_file") {
        const path = (args as { path?: string } | undefined)?.path ?? "/fake/sample.xml";
        return { content: FILES[path] ?? SAMPLE_XML, encoding: "UTF-8", mtimeMs: 2000, size: 999 };
      }
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });
    fireEvent(window, new Event("focus")); // vorgemerkt hinter dem Schließen-Dialog
    await new Promise((resolve) => setTimeout(resolve, 50));
    await user.click(screen.getByRole("button", { name: "Nicht speichern" }));

    vi.mocked(open).mockResolvedValueOnce("/fake/sample.xml");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("catalog");
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(screen.queryByText("Datei wurde extern geändert")).not.toBeInTheDocument();
  });

  it("unveränderte mtime/Größe lösen gar nichts aus", async () => {
    await openSampleFile();
    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "stat_file") return { mtimeMs: 1000, size: 100 }; // identisch zum Ladezeitpunkt
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });

    fireEvent(window, new Event("focus"));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(screen.queryByText("Datei wurde extern geändert")).not.toBeInTheDocument();
  });

  it("'Neu laden' übernimmt die geänderte Datei und behält Auswahl/aufgeklappte Knoten so gut wie möglich", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!); // P-1 aufklappen + selektieren

    const CHANGED_XML = `<?xml version="1.0" encoding="UTF-8"?>
<catalog>
  <person id="P-1">
    <name>Anna</name>
    <city>München</city>
  </person>
</catalog>`;
    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "stat_file") return { mtimeMs: 2000, size: 999 };
      if (cmd === "read_text_file") return { content: CHANGED_XML, encoding: "UTF-8", mtimeMs: 2000, size: 999 };
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });

    fireEvent(window, new Event("focus"));
    await user.click(await screen.findByRole("button", { name: "Neu laden" }));

    expect(await screen.findByText("München")).toBeInTheDocument();
    expect(screen.getByDisplayValue("P-1")).toBeInTheDocument(); // P-1 blieb ausgewaehlt
    expect(screen.queryByText("Datei wurde extern geändert")).not.toBeInTheDocument();
  });

  it("'Meine Version behalten' verwirft die externe Änderung", async () => {
    const user = await openSampleFile();
    vi.mocked(invoke).mockImplementation(async (cmd: unknown, args?: unknown) => {
      if (cmd === "stat_file") return { mtimeMs: 2000, size: 999 };
      if (cmd === "read_text_file") {
        const path = (args as { path?: string } | undefined)?.path ?? "/fake/sample.xml";
        return { content: FILES[path] ?? SAMPLE_XML, encoding: "UTF-8", mtimeMs: 1000, size: 100 };
      }
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });

    fireEvent(window, new Event("focus"));
    await user.click(await screen.findByRole("button", { name: "Meine Version behalten" }));

    expect(screen.queryByText("Datei wurde extern geändert")).not.toBeInTheDocument();
    expect(screen.getByText("catalog")).toBeInTheDocument(); // unveraendert, kein Reload gelaufen
  });

  it("automatisches Neuladen (Einstellung an) laedt ohne Dialog neu, wenn nichts Eigenes ungespeichert ist", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    await user.click(screen.getByRole("tab", { name: "Dateien & Start" }));
    await user.click(screen.getByRole("checkbox", { name: /Automatisch neu laden/ }));
    await user.click(screen.getByRole("button", { name: "Schließen" }));

    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "stat_file") return { mtimeMs: 2000, size: 999 };
      if (cmd === "read_text_file") return { content: SECOND_XML, encoding: "UTF-8", mtimeMs: 2000, size: 999 };
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });

    fireEvent(window, new Event("focus"));

    expect(await screen.findByText("inventory")).toBeInTheDocument();
    expect(screen.queryByText("Datei wurde extern geändert")).not.toBeInTheDocument();
  });

  it("bei ungespeicherten Änderungen erscheint der Dialog IMMER, auch mit aktivierter Automatik", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    await user.click(screen.getByRole("tab", { name: "Dateien & Start" }));
    await user.click(screen.getByRole("checkbox", { name: /Automatisch neu laden/ }));
    await user.click(screen.getByRole("button", { name: "Schließen" }));

    await user.click(screen.getByText("catalog")); // Wurzel selektieren
    fireEvent.keyDown(window, { key: "+", ctrlKey: true }); // Kind einfuegen -> Dokument "dirty"

    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "stat_file") return { mtimeMs: 2000, size: 999 };
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });

    fireEvent(window, new Event("focus"));

    expect(await screen.findByText("Datei wurde extern geändert")).toBeInTheDocument();
    expect(screen.getByText(/gibt es hier ungespeicherte Änderungen/)).toBeInTheDocument();
  });

  it("prüft den Dirty-Stand nach der asynchronen Dateiprüfung erneut", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    await user.click(screen.getByRole("tab", { name: "Dateien & Start" }));
    await user.click(screen.getByRole("checkbox", { name: /Automatisch neu laden/ }));
    await user.click(screen.getByRole("button", { name: "Schließen" }));

    const pendingStat = deferred<{ mtimeMs: number; size: number }>();
    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "stat_file") return pendingStat.promise;
      if (cmd === "read_text_file") return { content: SECOND_XML, encoding: "UTF-8", mtimeMs: 2000, size: 999 };
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });

    fireEvent(window, new Event("focus"));
    await waitFor(() => expect(vi.mocked(invoke).mock.calls.some(([cmd]) => cmd === "stat_file")).toBe(true));
    await user.click(screen.getByText("catalog"));
    fireEvent.keyDown(window, { key: "+", ctrlKey: true });
    await act(async () => pendingStat.resolve({ mtimeMs: 2000, size: 999 }));

    expect(await screen.findByText("Datei wurde extern geändert")).toBeInTheDocument();
    expect(screen.getByText(/gibt es hier ungespeicherte Änderungen/)).toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Meine Version behalten" }));
    expect(screen.queryByText("inventory")).not.toBeInTheDocument();
  });

  it("bricht Auto-Reload ab, wenn das Dokument während des Einlesens dirty wird", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    await user.click(screen.getByRole("tab", { name: "Dateien & Start" }));
    await user.click(screen.getByRole("checkbox", { name: /Automatisch neu laden/ }));
    await user.click(screen.getByRole("button", { name: "Schließen" }));

    const pendingRead = deferred<{ content: string; encoding: string; mtimeMs: number; size: number }>();
    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "stat_file") return { mtimeMs: 2000, size: 999 };
      if (cmd === "read_text_file") return pendingRead.promise;
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });

    fireEvent(window, new Event("focus"));
    await waitFor(() => expect(vi.mocked(invoke).mock.calls.some(([cmd]) => cmd === "read_text_file")).toBe(true));
    await user.click(screen.getByText("catalog"));
    fireEvent.keyDown(window, { key: "+", ctrlKey: true });
    await act(async () =>
      pendingRead.resolve({ content: SECOND_XML, encoding: "UTF-8", mtimeMs: 2000, size: 999 }),
    );

    expect(await screen.findByText("Datei wurde extern geändert")).toBeInTheDocument();
    expect(screen.getByText(/gibt es hier ungespeicherte Änderungen/)).toBeInTheDocument();
    expect(screen.getByText("catalog")).toBeInTheDocument();
    expect(screen.queryByText("inventory")).not.toBeInTheDocument();
  });

  it("verwirft Auto-Reload still, wenn während des Einlesens der Tab wechselt", async () => {
    const user = await openSampleFile();
    vi.mocked(open).mockResolvedValueOnce("/fake/second.xml");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("inventory");
    await user.click(screen.getByText("sample.xml", { selector: ".tab__label" }));
    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    await user.click(screen.getByRole("tab", { name: "Dateien & Start" }));
    await user.click(screen.getByRole("checkbox", { name: /Automatisch neu laden/ }));
    await user.click(screen.getByRole("button", { name: "Schließen" }));

    const pendingRead = deferred<{ content: string; encoding: string; mtimeMs: number; size: number }>();
    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "stat_file") return { mtimeMs: 2000, size: 999 };
      if (cmd === "read_text_file") return pendingRead.promise;
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });

    fireEvent(window, new Event("focus"));
    await waitFor(() => expect(vi.mocked(invoke).mock.calls.some(([cmd]) => cmd === "read_text_file")).toBe(true));
    await user.click(screen.getByText("second.xml", { selector: ".tab__label" }));
    await act(async () =>
      pendingRead.resolve({ content: SECOND_XML, encoding: "UTF-8", mtimeMs: 2000, size: 999 }),
    );

    await waitFor(() => expect(screen.queryByText("Datei wurde extern geändert")).not.toBeInTheDocument());
    expect(screen.getByText("inventory")).toBeInTheDocument();
  });

  // Only the active document was checked, only on window focus: an external change to a
  // background tab went unnoticed after switching to it, and saving overwrote it.
  it("prüft beim Wechsel auf einen Tab, ob seine Datei extern geändert wurde", async () => {
    const user = await openSampleFile();
    vi.mocked(open).mockResolvedValueOnce("/fake/second.xml");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("inventory");

    vi.mocked(invoke).mockImplementation(async (cmd: unknown, args?: unknown) => {
      const path = (args as { path?: string } | undefined)?.path;
      if (cmd === "stat_file") return path === "/fake/sample.xml" ? { mtimeMs: 2000, size: 999 } : { mtimeMs: 1000, size: 100 };
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });
    await user.click(screen.getByText("sample.xml", { selector: ".tab__label" }));

    expect(await screen.findByText("Datei wurde extern geändert")).toBeInTheDocument();
  });

  it("ignoriert ein Prüfergebnis, wenn inzwischen ein anderes Dokument aktiv ist", async () => {
    const user = await openSampleFile();
    vi.mocked(open).mockResolvedValueOnce("/fake/second.xml");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("inventory");
    await user.click(screen.getByText("sample.xml", { selector: ".tab__label" }));

    const pendingStat = deferred<{ mtimeMs: number; size: number }>();
    vi.mocked(invoke).mockImplementation(async (cmd: unknown, args?: unknown) => {
      // Switching tabs checks second.xml too (unchanged); only sample.xml's check is pending.
      if (cmd === "stat_file") {
        const path = (args as { path?: string } | undefined)?.path;
        return path === "/fake/sample.xml" ? pendingStat.promise : { mtimeMs: 1000, size: 100 };
      }
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });

    fireEvent(window, new Event("focus"));
    await waitFor(() => expect(vi.mocked(invoke).mock.calls.some(([cmd]) => cmd === "stat_file")).toBe(true));
    await user.click(screen.getByText("second.xml", { selector: ".tab__label" }));
    await act(async () => pendingStat.resolve({ mtimeMs: 2000, size: 999 }));

    await waitFor(() => expect(screen.queryByText("Datei wurde extern geändert")).not.toBeInTheDocument());
    expect(screen.getByText("inventory")).toBeInTheDocument();
  });

  it("merkt die externe Änderung vor, solange ein anderer Dialog offen ist", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "stat_file") return { mtimeMs: 2000, size: 999 };
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });

    fireEvent(window, new Event("focus"));
    await waitFor(() => expect(vi.mocked(invoke).mock.calls.some(([cmd]) => cmd === "stat_file")).toBe(true));

    expect(screen.getByText("Einstellungen", { selector: "h2" })).toBeInTheDocument();
    expect(screen.queryByText("Datei wurde extern geändert")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Schließen" }));
    expect(await screen.findByText("Datei wurde extern geändert")).toBeInTheDocument();
  });

  it("quittiert beim Behalten den neuesten Dateistand und meldet erst spätere Änderungen erneut", async () => {
    const user = await openSampleFile();
    let diskStat = { mtimeMs: 2000, size: 200 };
    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "stat_file") return { ...diskStat };
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });

    fireEvent(window, new Event("focus"));
    expect(await screen.findByText("Datei wurde extern geändert")).toBeInTheDocument();

    diskStat = { mtimeMs: 3000, size: 300 };
    await user.click(screen.getByRole("button", { name: "Meine Version behalten" }));
    await waitFor(() => expect(screen.queryByText("Datei wurde extern geändert")).not.toBeInTheDocument());

    fireEvent(window, new Event("focus"));
    await waitFor(() =>
      expect(vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "stat_file")).toHaveLength(3),
    );
    expect(screen.queryByText("Datei wurde extern geändert")).not.toBeInTheDocument();

    diskStat = { mtimeMs: 4000, size: 400 };
    fireEvent(window, new Event("focus"));
    expect(await screen.findByText("Datei wurde extern geändert")).toBeInTheDocument();
  });

  it("startet bei wiederholtem Behalten nur eine Quittierungsprüfung", async () => {
    const user = await openSampleFile();
    const pendingKeepStat = deferred<{ mtimeMs: number; size: number }>();
    let statCalls = 0;
    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "stat_file") {
        statCalls += 1;
        return statCalls === 1 ? { mtimeMs: 2000, size: 200 } : pendingKeepStat.promise;
      }
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });

    fireEvent(window, new Event("focus"));
    const keepMine = await screen.findByRole("button", { name: "Meine Version behalten" });
    fireEvent.click(keepMine);
    fireEvent.click(keepMine);

    expect(statCalls).toBe(2); // Fokusprüfung + genau eine Quittierungsprüfung
    await act(async () => pendingKeepStat.resolve({ mtimeMs: 3000, size: 300 }));
    await waitFor(() => expect(screen.queryByText("Datei wurde extern geändert")).not.toBeInTheDocument());
  });
});

describe("Ungespeicherte Änderungen beim Schließen", () => {
  /** Selektiert die Wurzel und fügt per Strg+Plus ein Kind ein — Dokument wird "dirty". */
  async function makeDirty(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    await user.click(screen.getByText("catalog"));
    fireEvent.keyDown(window, { key: "+", ctrlKey: true });
  }

  it("Tab schließen mit ungespeicherten Änderungen zeigt den Dialog; Abbrechen behält den Tab", async () => {
    const user = await openSampleFile();
    await makeDirty(user);

    await user.click(screen.getByTitle("Tab schließen"));
    expect(await screen.findByText("Ungespeicherte Änderungen")).toBeInTheDocument();
    expect(screen.getByText(/„sample.xml“ hat ungespeicherte Änderungen/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Abbrechen" }));
    expect(screen.queryByText("Ungespeicherte Änderungen")).not.toBeInTheDocument();
    expect(screen.getByText("catalog")).toBeInTheDocument();
  });

  it("„Nicht speichern“ schließt den Tab, ohne zu speichern", async () => {
    const user = await openSampleFile();
    await makeDirty(user);

    await user.click(screen.getByTitle("Tab schließen"));
    await user.click(await screen.findByRole("button", { name: "Nicht speichern" }));

    expect(screen.queryByText("catalog")).not.toBeInTheDocument();
    expect(vi.mocked(invoke).mock.calls.some(([cmd]) => cmd === "write_text_file")).toBe(false);
  });

  it("„Speichern“ speichert und schließt den Tab danach", async () => {
    const user = await openSampleFile();
    await makeDirty(user);

    await user.click(screen.getByTitle("Tab schließen"));
    // "Speichern" existiert auch als Toolbar-Button — nur im Dialog klicken.
    const dialog = (await screen.findByText("Ungespeicherte Änderungen")).closest(".settings-dialog")!;
    await user.click(within(dialog as HTMLElement).getByRole("button", { name: "Speichern" }));

    await waitFor(() =>
      expect(vi.mocked(invoke).mock.calls.some(([cmd]) => cmd === "write_text_file")).toBe(true),
    );
    await waitFor(() => expect(screen.queryByText("catalog")).not.toBeInTheDocument());
  });

  it("Tab ohne Änderungen schließt ohne Dialog", async () => {
    const user = await openSampleFile();
    await user.click(screen.getByTitle("Tab schließen"));
    expect(screen.queryByText("Ungespeicherte Änderungen")).not.toBeInTheDocument();
    expect(screen.queryByText("catalog")).not.toBeInTheDocument();
  });

  it("Fokus-Tab schließen fragt nicht, solange die Vollansicht das Dokument offen hält", async () => {
    const user = await openSampleFile();
    fireEvent.contextMenu(screen.getAllByText("person")[0]!.closest(".tree-row")!);
    await user.click(screen.getByRole("menuitem", { name: "Fokus ab hier öffnen" }));
    await screen.findByText("person — sample.xml", { selector: ".tab__label" });

    await user.click(screen.getByText("person", { selector: ".tree-row__name" }));
    fireEvent.keyDown(window, { key: "+", ctrlKey: true }); // dirty (geteilter CommandBus)

    const closeButtons = screen.getAllByTitle("Tab schließen");
    await user.click(closeButtons[1]!); // der Fokus-Tab

    expect(screen.queryByText("Ungespeicherte Änderungen")).not.toBeInTheDocument();
    expect(screen.getByText("catalog", { selector: ".tree-row__name" })).toBeInTheDocument();
  });

  it("„Alle Tabs schließen“ fragt auch dann, wenn Vollansicht und Fokus-Tab dasselbe geänderte Dokument zeigen", async () => {
    const user = await openSampleFile();
    await makeDirty(user);
    fireEvent.contextMenu(screen.getAllByText("person")[0]!.closest(".tree-row")!);
    await user.click(screen.getByRole("menuitem", { name: "Fokus ab hier öffnen" }));
    await screen.findByText("person — sample.xml", { selector: ".tab__label" });

    fireEvent.contextMenu(screen.getByText("sample.xml", { selector: ".tab__label" }));
    await user.click(await screen.findByRole("menuitem", { name: "Alle Tabs schließen" }));

    expect(await screen.findByText(/„sample.xml“ hat ungespeicherte Änderungen/)).toBeInTheDocument();
    expect(document.querySelectorAll(".tab__label")).toHaveLength(2); // noch nichts geschlossen

    await user.click(screen.getByRole("button", { name: "Nicht speichern" }));
    expect(document.querySelectorAll(".tab__label")).toHaveLength(0);
  });

  it("„Alle Tabs schließen“ fragt einmal für alle geänderten Dokumente statt beim ersten abzubrechen", async () => {
    const user = await openSampleFile();
    await makeDirty(user);
    vi.mocked(open).mockResolvedValueOnce("/fake/second.xml");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("second.xml", { selector: ".tab__label" });
    await user.click(screen.getByText("inventory"));
    fireEvent.keyDown(window, { key: "+", ctrlKey: true });

    fireEvent.contextMenu(screen.getByText("second.xml", { selector: ".tab__label" }));
    await user.click(await screen.findByRole("menuitem", { name: "Alle Tabs schließen" }));

    expect(await screen.findByText(/2 Dokumente haben ungespeicherte Änderungen/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Nicht speichern" }));
    expect(document.querySelectorAll(".tab__label")).toHaveLength(0);
  });

  it("Fenster schließen mit ungespeicherten Änderungen wird abgefangen; „Nicht speichern“ zerstört das Fenster", async () => {
    const user = await openSampleFile();
    await makeDirty(user);
    await waitFor(() => expect(windowMock.closeHandlers).toHaveLength(1));

    const event = { preventDefault: vi.fn() };
    act(() => windowMock.closeHandlers.forEach((handler) => handler(event)));

    expect(event.preventDefault).toHaveBeenCalled();
    expect(await screen.findByText("Ungespeicherte Änderungen")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Nicht speichern" }));
    await waitFor(() => expect(windowMock.destroy).toHaveBeenCalled());
  });

  it("Fenster schließen ohne ungespeicherte Änderungen läuft ungehindert durch", async () => {
    await openSampleFile();
    await waitFor(() => expect(windowMock.closeHandlers).toHaveLength(1));

    const event = { preventDefault: vi.fn() };
    act(() => windowMock.closeHandlers.forEach((handler) => handler(event)));

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(screen.queryByText("Ungespeicherte Änderungen")).not.toBeInTheDocument();
  });

  it("„Alle speichern“ beim Fenster-Schließen speichert jedes geänderte Dokument und zerstört dann das Fenster", async () => {
    const user = await openSampleFile();
    await makeDirty(user);

    vi.mocked(open).mockResolvedValueOnce("/fake/second.xml");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("inventory");
    await user.click(screen.getByText("inventory"));
    fireEvent.keyDown(window, { key: "+", ctrlKey: true }); // zweites Dokument dirty

    await waitFor(() => expect(windowMock.closeHandlers).toHaveLength(1));
    const event = { preventDefault: vi.fn() };
    act(() => windowMock.closeHandlers.forEach((handler) => handler(event)));

    expect(await screen.findByText(/2 Dokumente haben ungespeicherte Änderungen/)).toBeInTheDocument();
    expect(screen.getByText("sample.xml", { selector: ".close-dialog__files li" })).toBeInTheDocument();
    expect(screen.getByText("second.xml", { selector: ".close-dialog__files li" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Alle speichern" }));

    await waitFor(() => {
      const writes = vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "write_text_file");
      expect(writes.map(([, args]) => (args as { path: string }).path).sort()).toEqual([
        "/fake/sample.xml",
        "/fake/second.xml",
      ]);
    });
    await waitFor(() => expect(windowMock.destroy).toHaveBeenCalled());
  });
});

describe("Base64-Decode-Ansicht", () => {
  async function openBlobFile() {
    const user = userEvent.setup();
    renderApp();
    vi.mocked(open).mockResolvedValueOnce("/fake/blob.xml");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("vol");
    return user;
  }

  it("zeigt Badges an Base64-Zeilen; Klick auf Text-Inhalt öffnet die Vorschau, daraus wird ein neuer Tab", async () => {
    const user = await openBlobFile();

    const badges = screen.getAllByText("base64", { selector: ".tree-row__base64" });
    expect(badges.length).toBeGreaterThanOrEqual(2); // textblob + pdfblob

    await user.click(badges[0]!); // textblob → dekodierter XML-Text
    expect(await screen.findByText("Dekodierter Base64-Inhalt")).toBeInTheDocument();
    expect(screen.getByText(/x{60}/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Als neuen Tab öffnen" }));
    expect(await screen.findByText("Unbenannt-1", { selector: ".tab__label" })).toBeInTheDocument();
    expect(screen.getByText("hello", { selector: ".tree-row__name" })).toBeInTheDocument();
  });

  it("Binärinhalt (PDF) wird per open_decoded_file extern geöffnet, mit Statusmeldung", async () => {
    const user = await openBlobFile();

    const badges = screen.getAllByText("base64", { selector: ".tree-row__base64" });
    await user.click(badges[1]!); // pdfblob

    await waitFor(() => {
      const call = vi.mocked(invoke).mock.calls.find(([cmd]) => cmd === "open_decoded_file");
      expect(call).toBeDefined();
      expect((call![1] as { extension: string }).extension).toBe("pdf");
    });
    expect(await screen.findByText(/Dekodierter Inhalt geöffnet: \/tmp\/jaxel-decoded-1\.pdf/)).toBeInTheDocument();
    expect(screen.queryByText("Dekodierter Base64-Inhalt")).not.toBeInTheDocument(); // kein Dialog
  });

  it("Attribut mit Base64-Wert bekommt im Attribute-Panel ein Badge", async () => {
    const user = await openBlobFile();
    await user.click(screen.getByText("meta"));

    const panel = document.querySelector(".attributes-panel")!;
    await user.click(within(panel as HTMLElement).getByText("base64"));

    expect(await screen.findByText("Dekodierter Base64-Inhalt")).toBeInTheDocument();
    expect(screen.getByText(/Nur Text im Attribut/)).toBeInTheDocument();
    // Freitext ist weder XML noch JSON — kein "Als neuen Tab öffnen".
    expect(screen.queryByRole("button", { name: "Als neuen Tab öffnen" })).not.toBeInTheDocument();
  });

  it("Kontextmenü-Fallback: ungültiges Base64 zeigt eine Fehlermeldung, Container sind deaktiviert", async () => {
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!); // aufklappen, damit "Berlin" sichtbar ist

    fireEvent.contextMenu((await screen.findByText("Berlin")).closest(".tree-row")!);
    await user.click(screen.getByRole("menuitem", { name: "Base64 dekodieren" }));
    expect(await screen.findByText("Der Wert ist kein gültiges Base64")).toBeInTheDocument();

    fireEvent.contextMenu(screen.getAllByText("person")[0]!.closest(".tree-row")!);
    expect(screen.getByRole("menuitem", { name: "Base64 dekodieren" })).toBeDisabled();
  });

  it("kurze Werte bekommen KEIN Badge (Mindestlänge der Heuristik)", async () => {
    await openSampleFile();
    expect(screen.queryByText("base64", { selector: ".tree-row__base64" })).not.toBeInTheDocument();
  });
});

describe("Sitzung wiederherstellen", () => {
  it("öffnet die Tabs der letzten Sitzung beim Start und aktiviert den gemerkten Tab", async () => {
    localStorage.setItem(
      "jaxel.session",
      JSON.stringify({ paths: ["/fake/sample.xml", "/fake/second.xml"], activePath: "/fake/sample.xml" }),
    );
    renderApp();

    expect(await screen.findByText("sample.xml", { selector: ".tab__label" })).toBeInTheDocument();
    expect(await screen.findByText("second.xml", { selector: ".tab__label" })).toBeInTheDocument();
    // Der gemerkte aktive Tab (sample.xml) zeigt seinen Baum, nicht der zuletzt geöffnete.
    expect(await screen.findByText("catalog")).toBeInTheDocument();
    expect(screen.queryByText("inventory")).not.toBeInTheDocument();
  });

  it("stellt nichts wieder her, wenn die Einstellung deaktiviert ist", async () => {
    localStorage.setItem("jaxel.settings", JSON.stringify({ restoreSession: false }));
    localStorage.setItem("jaxel.session", JSON.stringify({ paths: ["/fake/sample.xml"], activePath: null }));
    renderApp();

    expect(await screen.findByText("Datei öffnen…")).toBeInTheDocument(); // Startscreen
    expect(screen.queryByText("sample.xml", { selector: ".tab__label" })).not.toBeInTheDocument();
  });

  it("merkt sich geöffnete Dateien in der Sitzung", async () => {
    await openSampleFile();
    await waitFor(() => {
      const session = JSON.parse(localStorage.getItem("jaxel.session") ?? "{}") as { paths?: string[] };
      expect(session.paths).toEqual(["/fake/sample.xml"]);
    });
  });

  it("überspringt verschwundene Dateien still und öffnet den Rest", async () => {
    localStorage.setItem(
      "jaxel.session",
      JSON.stringify({ paths: ["/fake/missing.xml", "/fake/sample.xml"], activePath: null }),
    );
    vi.mocked(invoke).mockImplementation(async (cmd: unknown, args?: unknown) => {
      if (cmd === "take_pending_open_paths") return [];
      if (cmd === "read_text_file") {
        const path = (args as { path?: string } | undefined)?.path ?? "";
        if (!FILES[path]) throw new Error("Datei nicht gefunden");
        return { content: FILES[path]!, encoding: "UTF-8", mtimeMs: 1000, size: 100 };
      }
      if (cmd === "stat_file") return { mtimeMs: 1000, size: 100 };
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });
    renderApp();

    expect(await screen.findByText("sample.xml", { selector: ".tab__label" })).toBeInTheDocument();
    expect(screen.queryByText("missing.xml", { selector: ".tab__label" })).not.toBeInTheDocument();
  });
});

describe("Öffnen mit / Kommandozeilen-Pfade (pending open paths)", () => {
  it("aktiviert beim Start den übergebenen Pfad nach der Sitzungswiederherstellung", async () => {
    localStorage.setItem(
      "jaxel.session",
      JSON.stringify({ paths: ["/fake/sample.xml"], activePath: "/fake/sample.xml" }),
    );
    vi.mocked(invoke).mockImplementation(async (cmd: unknown, args?: unknown) => {
      if (cmd === "take_pending_open_paths") return ["/fake/second.xml"];
      if (cmd === "read_text_file") {
        const path = (args as { path?: string } | undefined)?.path ?? "/fake/sample.xml";
        return { content: FILES[path] ?? SAMPLE_XML, encoding: "UTF-8", mtimeMs: 1000, size: 100 };
      }
      if (cmd === "stat_file") return { mtimeMs: 1000, size: 100 };
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });

    renderApp();

    expect(await screen.findByText("inventory")).toBeInTheDocument();
    expect(screen.queryByText("catalog")).not.toBeInTheDocument();
  });

  it("öffnet beim Start ALLE wartenden Pfade, nicht nur den ersten", async () => {
    vi.mocked(invoke).mockImplementation(async (cmd: unknown, args?: unknown) => {
      if (cmd === "take_pending_open_paths") return ["/fake/sample.xml", "/fake/second.xml"];
      if (cmd === "read_text_file") {
        const path = (args as { path?: string } | undefined)?.path ?? "/fake/sample.xml";
        return { content: FILES[path] ?? SAMPLE_XML, encoding: "UTF-8", mtimeMs: 1000, size: 100 };
      }
      if (cmd === "stat_file") return { mtimeMs: 1000, size: 100 };
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });

    renderApp();

    expect(await screen.findByText("sample.xml", { selector: ".tab__label" })).toBeInTheDocument();
    expect(await screen.findByText("second.xml", { selector: ".tab__label" })).toBeInTheDocument();
  });

  it("zweite Instanz: das Event zieht die Queue erneut ab und öffnet die Datei im laufenden Fenster", async () => {
    await openSampleFile();
    await waitFor(() => expect(eventMock.listeners.has("jaxel://pending-open-paths")).toBe(true));

    // Die zweite Instanz hat "/fake/second.xml" in die Queue gelegt und pingt uns jetzt an.
    vi.mocked(invoke).mockImplementation(async (cmd: unknown, args?: unknown) => {
      if (cmd === "take_pending_open_paths") return ["/fake/second.xml"];
      if (cmd === "read_text_file") {
        const path = (args as { path?: string } | undefined)?.path ?? "/fake/sample.xml";
        return { content: FILES[path] ?? SAMPLE_XML, encoding: "UTF-8", mtimeMs: 1000, size: 100 };
      }
      if (cmd === "stat_file") return { mtimeMs: 1000, size: 100 };
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });
    await act(async () => eventMock.listeners.get("jaxel://pending-open-paths")!());

    expect(await screen.findByText("second.xml", { selector: ".tab__label" })).toBeInTheDocument();
    expect(await screen.findByText("inventory")).toBeInTheDocument(); // neuer Tab ist aktiv
    expect(screen.getByText("sample.xml", { selector: ".tab__label" })).toBeInTheDocument(); // alter Tab bleibt
  });
});

describe("Kommentare im Baum", () => {
  async function openCommentedFile() {
    const user = userEvent.setup();
    renderApp();
    vi.mocked(open).mockResolvedValueOnce("/fake/kommentare.xml");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("catalog");
    return user;
  }

  function rowOf(text: string): HTMLElement {
    return screen.getAllByText(text)[0]!.closest(".tree-row") as HTMLElement;
  }

  async function openContextMenuOn(user: ReturnType<typeof userEvent.setup>, row: HTMLElement) {
    fireEvent.contextMenu(row);
    await screen.findByRole("menu");
  }

  it("zeigt einen Prosa-Kommentar als eigene Zeile mit Kommentar-Optik", async () => {
    await openCommentedFile();
    const comment = await screen.findByText("die erste Person");
    expect(comment.closest(".tree-row")).toHaveClass("tree-row--comment");
  });

  it("zeigt einen auskommentierten Teilbaum aufklappbar an", async () => {
    const user = await openCommentedFile();
    // Der Kommentar enthält wohlgeformtes XML — sein Inhalt ist als Struktur ausklappbar.
    const commentRow = rowOf('<person id="P-9"><name>Zoe</name></person>');
    await user.click(commentRow);
    const inner = await screen.findByText("person", { selector: ".tree-row--in-comment .tree-row__name" });
    expect(inner).toBeInTheDocument();
  });

  it("kommentiert einen Knoten über das Kontextmenü aus", async () => {
    const user = await openCommentedFile();
    const personRow = rowOf("person");
    await user.click(personRow);
    await openContextMenuOn(user, personRow);

    await user.click(screen.getByRole("menuitem", { name: "Auskommentieren" }));

    // Aus dem Knoten ist eine Kommentarzeile mit seinem Markup geworden.
    const commented = await screen.findByText(/^<person id="P-1">/);
    expect(commented.closest(".tree-row")).toHaveClass("tree-row--comment");
  });

  it("graut Auskommentieren aus, wenn der Knoten -- enthält", async () => {
    const user = await openCommentedFile();
    const notizRow = rowOf("notiz");
    await user.click(notizRow);
    await openContextMenuOn(user, notizRow);

    expect(screen.getByRole("menuitem", { name: "Auskommentieren" })).toBeDisabled();
  });

  it("holt einen auskommentierten Teilbaum über Einkommentieren zurück", async () => {
    const user = await openCommentedFile();
    const commentRow = rowOf('<person id="P-9"><name>Zoe</name></person>');
    await user.click(commentRow);
    await openContextMenuOn(user, commentRow);

    await user.click(screen.getByRole("menuitem", { name: "Einkommentieren" }));

    // Die Kommentarzeile ist weg; an ihrer Stelle steht ein gewöhnlicher Knoten.
    await waitFor(() =>
      expect(screen.queryByText(/^<person id="P-9">/)).not.toBeInTheDocument(),
    );
    const revived = screen.getAllByText("person").map((el) => el.closest(".tree-row"));
    expect(revived.some((row) => row && !row.classList.contains("tree-row--in-comment"))).toBe(true);
  });

  it("sperrt das Bearbeiten innerhalb eines auskommentierten Teilbaums", async () => {
    const user = await openCommentedFile();
    const commentRow = rowOf('<person id="P-9"><name>Zoe</name></person>');
    await user.click(commentRow);
    const inner = await screen.findByText("person", { selector: ".tree-row--in-comment .tree-row__name" });

    await user.dblClick(inner);

    // Kein Editor: die Änderung ginge beim Speichern verloren, weil der Rohtext geschrieben wird.
    expect(screen.queryByDisplayValue("person")).not.toBeInTheDocument();
  });

  it("graut Löschen und Duplizieren innerhalb eines Kommentars aus", async () => {
    const user = await openCommentedFile();
    const commentRow = rowOf('<person id="P-9"><name>Zoe</name></person>');
    await user.click(commentRow);
    const inner = await screen.findByText("person", { selector: ".tree-row--in-comment .tree-row__name" });
    await user.click(inner.closest(".tree-row") as HTMLElement);
    await openContextMenuOn(user, inner.closest(".tree-row") as HTMLElement);

    expect(screen.getByRole("menuitem", { name: "Löschen Entf" })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: "Duplizieren Strg+D" })).toBeDisabled();
  });

  it("weist ein -- beim Bearbeiten eines Kommentartexts zurück", async () => {
    const user = await openCommentedFile();
    const proseRow = rowOf("die erste Person");
    const text = within(proseRow).getByText("die erste Person");

    await user.dblClick(text);
    const input = await screen.findByDisplayValue("die erste Person");
    await user.clear(input);
    await user.type(input, "A--B");
    await user.keyboard("{Enter}");

    expect(await screen.findByText(/„--“|"--"|--/, { selector: ".toast__message" })).toBeInTheDocument();
    // Der Kommentar bleibt unverändert.
    expect(queryTreeText("die erste Person")).toBeInTheDocument();
  });

  it("legt über das Kontextmenü einen neuen Kommentar an", async () => {
    const user = await openCommentedFile();
    const personRow = rowOf("person");
    await user.click(personRow);
    await openContextMenuOn(user, personRow);

    await user.click(screen.getByRole("menuitem", { name: "Kommentar einfügen" }));

    // Der neue Kommentar ist sofort im Bearbeiten-Modus (die Attribut-Felder rechts sind
    // ebenfalls Textboxen, deshalb gezielt auf den Inline-Editor im Baum prüfen).
    await waitFor(() => expect(document.querySelector(".tree-row__editor")).not.toBeNull());
  });

  it("fügt Strg+V nicht in einen auskommentierten Teilbaum ein", async () => {
    const user = await openCommentedFile();
    stubClipboard();
    readText.mockResolvedValue("<extra/>");
    const commentRow = rowOf('<person id="P-9"><name>Zoe</name></person>');
    await user.click(commentRow);
    const inner = await screen.findByText("person", { selector: ".tree-row--in-comment .tree-row__name" });
    await user.click(inner.closest(".tree-row") as HTMLElement);

    fireEvent.keyDown(window, { key: "v", ctrlKey: true });

    // Eingefügt hinter einem Knoten im Kommentar, verschwände der Knoten beim nächsten Speichern.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText("extra", { selector: ".tree-row__name" })).not.toBeInTheDocument();
    await openContextMenuOn(user, inner.closest(".tree-row") as HTMLElement);
    expect(screen.getByRole("menuitem", { name: "Einfügen Strg+V" })).toBeDisabled();
  });

  it("legt unter einem Kommentar kein Kind an", async () => {
    const user = await openCommentedFile();
    const proseRow = rowOf("die erste Person");
    await user.click(proseRow);

    fireEvent.keyDown(window, { key: "+", ctrlKey: true, shiftKey: true });

    // Ein Kind unter einem Kommentar ginge beim Speichern verloren: geschrieben wird nur der Text.
    expect(document.querySelector(".tree-row__editor")).toBeNull();
    expect(proseRow).toHaveClass("tree-row--comment");
    expect(screen.queryByText("node", { selector: ".tree-row__name" })).not.toBeInTheDocument();
  });

  function pointInRow(row: HTMLElement, fraction: number): number {
    const rect = row.getBoundingClientRect();
    return rect.top + rect.height * fraction;
  }

  /** Row labels in tree order — the drag ghost (a clone on document.body) is not counted. */
  function treeOrder(): string[] {
    return Array.from(document.querySelectorAll(".tree-view .tree-row")).map((row) => row.textContent ?? "");
  }

  it("verschiebt einen Kommentar per Drag&Drop", async () => {
    await openCommentedFile();
    const comment = rowOf("die erste Person");
    const notiz = rowOf("notiz");

    fireEvent.dragStart(comment, { dataTransfer: new DataTransfer() });
    fireEvent.dragOver(notiz, { clientY: pointInRow(notiz, 0.9), dataTransfer: new DataTransfer() });
    expect(document.querySelector(".tree-row--drop-after")).not.toBeNull();
    fireEvent.drop(notiz, { dataTransfer: new DataTransfer() });

    const order = treeOrder();
    const commentAt = order.findIndex((text) => text.includes("die erste Person"));
    const notizAt = order.findIndex((text) => text.includes("notiz"));
    expect(commentAt).toBeGreaterThan(notizAt);
  });

  it("zeigt beim Ziehen in einen auskommentierten Teilbaum keine Ablage an", async () => {
    const user = await openCommentedFile();
    await user.click(rowOf('<person id="P-9"><name>Zoe</name></person>'));
    const inner = (
      await screen.findByText("person", { selector: ".tree-row--in-comment .tree-row__name" })
    ).closest(".tree-row") as HTMLElement;
    const notiz = rowOf("notiz");

    fireEvent.dragStart(notiz, { dataTransfer: new DataTransfer() });
    fireEvent.dragOver(inner, { clientY: pointInRow(inner, 0.9), dataTransfer: new DataTransfer() });
    expect(document.querySelector(".tree-row--drop-after")).toBeNull();
    fireEvent.dragOver(inner, { clientY: pointInRow(inner, 0.5), dataTransfer: new DataTransfer() });
    expect(document.querySelector(".tree-row--drop-into")).toBeNull();
    // Zeilen innerhalb des Kommentars lassen sich gar nicht erst ziehen.
    expect(inner).toHaveAttribute("draggable", "false");
  });

  it("zeigt die Attribute eines Knotens im Kommentar schreibgeschützt an", async () => {
    const user = await openCommentedFile();
    await user.click(rowOf('<person id="P-9"><name>Zoe</name></person>'));
    const inner = await screen.findByText("person", { selector: ".tree-row--in-comment .tree-row__name" });
    await user.click(inner.closest(".tree-row") as HTMLElement);

    const panel = document.querySelector(".attributes-panel") as HTMLElement;
    expect(within(panel).getByLabelText("id")).toHaveAttribute("readonly");
    expect(within(panel).queryByTitle("Attribut entfernen")).not.toBeInTheDocument();
    expect(within(panel).queryByPlaceholderText("Name")).not.toBeInTheDocument();
    expect(within(panel).getByText(/schreibgeschützt/i)).toBeInTheDocument();
  });

  it("graut Einkommentieren bei einem Prosa-Kommentar aus", async () => {
    const user = await openCommentedFile();
    const proseRow = rowOf("die erste Person");
    await user.click(proseRow);
    await openContextMenuOn(user, proseRow);

    expect(screen.getByRole("menuitem", { name: "Einkommentieren" })).toBeDisabled();
  });
});

describe("Bezeichner kopieren", () => {
  it("kopiert den Namen des ausgewählten Knotens über das Bearbeiten-Menü", async () => {
    const user = await openSampleFile();
    stubClipboard();
    await user.click(screen.getAllByText("person")[0]!);

    await user.click(screen.getByRole("menuitem", { name: "Bearbeiten" }));
    await user.click(screen.getByRole("menuitem", { name: /^Bezeichner kopieren/ }));
    expect(writeText).toHaveBeenCalledWith("person");
    expect(await screen.findByText("Bezeichner kopiert")).toBeInTheDocument();
  });

  it("Strg+Alt+C kopiert den Namen, Strg+C weiterhin den Knoten", async () => {
    const user = await openSampleFile();
    stubClipboard();
    await user.click(screen.getAllByText("person")[1]!);
    await user.click(await screen.findByText("Hamburg"));

    fireEvent.keyDown(window, { key: "c", code: "KeyC", ctrlKey: true, altKey: true });
    expect(writeText).toHaveBeenLastCalledWith("city");
    fireEvent.keyDown(window, { key: "c", code: "KeyC", ctrlKey: true });
    expect(writeText).toHaveBeenLastCalledWith("<city>Hamburg</city>");
  });

  it("Mehrfachauswahl: ein Name pro Zeile in Baumreihenfolge", async () => {
    const user = await openSampleFile();
    stubClipboard();
    await user.click(screen.getAllByText("person")[0]!);
    fireEvent.click(screen.getAllByText("person")[1]!.closest(".tree-row")!, { ctrlKey: true });

    fireEvent.keyDown(window, { key: "c", code: "KeyC", ctrlKey: true, altKey: true });
    expect(writeText).toHaveBeenLastCalledWith("person\nperson");
  });

  it("ist bei einem Kommentar deaktiviert, Kontextmenü bietet den Eintrag an", async () => {
    const user = userEvent.setup();
    renderApp();
    vi.mocked(open).mockResolvedValueOnce("/fake/kommentare.xml");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("catalog");
    const commentRow = screen.getByText("die erste Person").closest(".tree-row")!;
    await user.click(commentRow);
    fireEvent.contextMenu(commentRow);
    expect(screen.getByRole("menuitem", { name: /Bezeichner kopieren/ })).toBeDisabled();
    fireEvent.keyDown(window, { key: "Escape" });

    fireEvent.contextMenu(screen.getByText("catalog").closest(".tree-row")!);
    expect(screen.getByRole("menuitem", { name: /Bezeichner kopieren/ })).toBeEnabled();
  });
});

describe("Zoom und Vollbild", () => {
  function fontSize(): string {
    return document.querySelector<HTMLElement>(".app-shell")!.style.getPropertyValue("--editor-font-size");
  }

  it("Strg+Mausrad verstellt die Schriftgröße in 1-px-Schritten, begrenzt auf 10 bis 20", async () => {
    await openSampleFile();
    expect(fontSize()).toBe("12px");
    const up = new WheelEvent("wheel", { deltaY: -100, ctrlKey: true, cancelable: true });
    window.dispatchEvent(up);
    await waitFor(() => expect(fontSize()).toBe("13px"));
    expect(up.defaultPrevented).toBe(true);
    for (let i = 0; i < 12; i++) {
      window.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, ctrlKey: true, cancelable: true }));
    }
    await waitFor(() => expect(fontSize()).toBe("20px"));
    for (let i = 0; i < 15; i++) {
      window.dispatchEvent(new WheelEvent("wheel", { deltaY: 100, ctrlKey: true, cancelable: true }));
    }
    await waitFor(() => expect(fontSize()).toBe("10px"));
    expect(JSON.parse(localStorage.getItem("jaxel.settings")!).editorFontSize).toBe(10);
  });

  it("Mausrad ohne Strg ändert nichts; Strg+0 setzt auf 12 zurück", async () => {
    await openSampleFile();
    const plain = new WheelEvent("wheel", { deltaY: -100, cancelable: true });
    window.dispatchEvent(plain);
    expect(plain.defaultPrevented).toBe(false);
    expect(fontSize()).toBe("12px");
    window.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, ctrlKey: true, cancelable: true }));
    await waitFor(() => expect(fontSize()).toBe("13px"));
    fireEvent.keyDown(window, { key: "0", ctrlKey: true });
    await waitFor(() => expect(fontSize()).toBe("12px"));
  });

  it("F11 schaltet den Vollbildmodus um", async () => {
    await openSampleFile();
    fireEvent.keyDown(window, { key: "F11" });
    await waitFor(() => expect(windowMock.setFullscreen).toHaveBeenCalledWith(true));
    windowMock.isFullscreen.mockResolvedValue(true);
    fireEvent.keyDown(window, { key: "F11" });
    await waitFor(() => expect(windowMock.setFullscreen).toHaveBeenCalledWith(false));
  });

  it("maximiert beim Start nur, wenn die Einstellung an ist", async () => {
    renderApp();
    await screen.findAllByRole("button", { name: "Datei öffnen…" });
    expect(windowMock.maximize).not.toHaveBeenCalled();
    cleanup();
    localStorage.setItem("jaxel.settings", JSON.stringify({ startMaximized: true }));
    renderApp();
    await waitFor(() => expect(windowMock.maximize).toHaveBeenCalledTimes(1));
  });
});

describe("JSONL (nur ansehen)", () => {
  async function openJsonl(path = "/fake/mongod.log.jsonl") {
    vi.mocked(open).mockResolvedValueOnce(path);
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("Schreibgeschützt (JSONL)");
    return user;
  }

  /** Die Datensatz-Zeilen (alle `$root`-Knoten unterhalb der Wurzel, ohne Fehlerzeilen). */
  const recordRows = (): HTMLElement[] =>
    Array.from(document.querySelectorAll<HTMLElement>(".tree-row"))
      .filter((row) => row.querySelector(".tree-row__name")?.textContent === "$root")
      .slice(1);
  const invalidRows = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>(".tree-row--invalid"));
  const writeCalls = (): unknown[] => vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "write_text_file");

  it("öffnet .jsonl, .ndjson und .JSONL als JSONL: ein Datensatz je Zeile unter $root", async () => {
    await openJsonl();
    expect(recordRows()).toHaveLength(3); // Leerzeile zählt nicht
    expect(screen.getByText("Zeile 3: ungültiges JSON")).toBeInTheDocument();
    cleanup();
    await openJsonl("/fake/sauber.ndjson");
    expect(recordRows()).toHaveLength(2);
    cleanup();
    await openJsonl("/fake/GROSS.JSONL");
    expect(recordRows()).toHaveLength(2);
  });

  it("erkennt mongod.log am Inhalt als JSONL und zeigt einmalig die Info", async () => {
    await openJsonl("/fake/mongod.log");
    expect(recordRows()).toHaveLength(2);
    expect(screen.getByText("Als JSONL erkannt (eine JSON-Zeile pro Datensatz) – schreibgeschützt")).toBeInTheDocument();
  });

  it("zeigt einen Hinweis zu fehlerhaften Zeilen und springt per Knopf zur ersten", async () => {
    const user = await openJsonl();
    expect(screen.getByText("1 fehlerhafte Zeile")).toBeInTheDocument();
    const bad = invalidRows()[0]!;
    expect(bad.textContent).toContain("Zeile 3: ungültiges JSON");
    expect(bad.textContent).toContain('"msg":"abgeschnitten'); // Rohtext der Zeile als Wert
    expect(bad.getAttribute("title")).toMatch(/position/i); // Parserfehler als Tooltip
    expect(bad).not.toHaveClass("tree-row--selected");

    await user.click(screen.getByRole("button", { name: "Zur ersten springen" }));
    await waitFor(() => expect(invalidRows()[0]).toHaveClass("tree-row--selected"));
  });

  it("zeigt bei einer sauberen Datei nur den Schreibschutz-Hinweis", async () => {
    await openJsonl("/fake/sauber.ndjson");
    expect(screen.queryByText(/fehlerhafte Zeile/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Zur ersten springen" })).not.toBeInTheDocument();
  });

  it("sperrt Speichern, Speichern unter und Rückgängig in Menü und per Tastatur", async () => {
    const user = await openJsonl();
    await user.click(screen.getByRole("menuitem", { name: "Datei" }));
    expect(screen.getByRole("menuitem", { name: /^Speichern Strg\+S/ })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: /Speichern unter/ })).toBeDisabled();
    await user.keyboard("{Escape}");

    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    fireEvent.keyDown(window, { key: "S", ctrlKey: true, shiftKey: true });
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(writeCalls()).toHaveLength(0);
    expect(vi.mocked(save)).not.toHaveBeenCalled();
  });

  it("sperrt alle ändernden Baumaktionen: Entf, F2, Enter, Strg+D, Strg+Plus, Einfügen, Doppelklick, Menüs", async () => {
    const user = await openJsonl();
    stubClipboard();
    readText.mockResolvedValue('{"neu": 1}');
    await user.click(recordRows()[0]!);
    const before = document.querySelectorAll(".tree-row").length;

    fireEvent.keyDown(window, { key: "Delete" });
    fireEvent.keyDown(window, { key: "F2" });
    fireEvent.keyDown(window, { key: "Enter" });
    fireEvent.keyDown(window, { key: "d", ctrlKey: true });
    fireEvent.keyDown(window, { key: "+", ctrlKey: true });
    fireEvent.keyDown(window, { key: "+", ctrlKey: true, shiftKey: true });
    fireEvent.keyDown(window, { key: "v", ctrlKey: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.querySelectorAll(".tree-row")).toHaveLength(before);
    expect(document.querySelector(".tree-row input, .tree-row textarea")).toBeNull();

    fireEvent.doubleClick(recordRows()[0]!.querySelector(".tree-row__name")!);
    expect(document.querySelector(".tree-row input, .tree-row textarea")).toBeNull();
    expect(recordRows()[0]).toHaveProperty("draggable", false);

    await user.click(screen.getByRole("menuitem", { name: "Bearbeiten" }));
    for (const name of [/^Rückgängig/, /^Wiederholen|^Wiederherstellen/, /^Kind hinzufügen/, /^Duplizieren/, /^Löschen/, /^Einfügen/]) {
      const item = screen.queryByRole("menuitem", { name });
      if (item) expect(item, String(name)).toBeDisabled();
    }
    await user.keyboard("{Escape}");

    fireEvent.contextMenu(recordRows()[0]!);
    await screen.findByRole("menu");
    for (const name of [/^Kind hinzufügen/, /^Duplizieren/, /^Löschen/, /^Einfügen/, /^Auskommentieren/]) {
      expect(screen.getByRole("menuitem", { name }), String(name)).toBeDisabled();
    }
    expect(screen.getByRole("menuitem", { name: /^Knoten kopieren/ })).toBeEnabled();
    expect(screen.getByRole("menuitem", { name: /Vollständigen Pfad kopieren/ })).toBeEnabled();
  });

  it("lässt Kopieren zu: Pfad und Knoten", async () => {
    const user = await openJsonl();
    stubClipboard();
    await user.click(recordRows()[1]!);

    fireEvent.keyDown(window, { key: "C", ctrlKey: true, shiftKey: true });
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/^\$root(\.\$root)?(\[1\])?$/));
    await clickMenuItem(user, "Bearbeiten", "Pfad kopieren");
    expect(writeText).toHaveBeenLastCalledWith("$root[1]");

    fireEvent.keyDown(window, { key: "c", ctrlKey: true });
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(expect.stringContaining('"msg": "Slow query"')));
  });

  it("Suche findet Werte in Datensätzen; Ersetzen wird nicht angeboten", async () => {
    const user = await openJsonl();
    fireEvent.keyDown(window, { key: "f", ctrlKey: true });
    const query = await screen.findByPlaceholderText("Suchbegriff…");
    await user.type(query, "Slow query");
    expect(await screen.findByText("1/1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Alle ersetzen" })).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Ersetzen durch…")).not.toBeInTheDocument();
  });

  it("Quelltextansicht ist nur lesbar und springt zur Zeile des Datensatzes", async () => {
    const user = await openJsonl();
    await user.click(recordRows()[2]!); // Zeile 5 der Datei (Zeile 4 ist leer)
    fireEvent.keyDown(window, { key: "u", ctrlKey: true });
    await screen.findByRole("region", { name: "Quelltext" });
    await waitFor(() => expect(document.querySelector(".source-row--target")?.getAttribute("data-line")).toBe("5")); // 1-basiert: 5. Zeile der Datei
    const lines = Array.from(document.querySelectorAll<HTMLElement>(".source-row .source-row__text")).map((el) => el.textContent ?? "");
    expect(lines).toHaveLength(5);
    expect(lines[2]).toContain("abgeschnitten");
    // Schreibschutz-Hinweis bleibt, Strg+S tut auch hier nichts
    expect(screen.getByText("Schreibgeschützt (JSONL)")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(writeCalls()).toHaveLength(0);
  });

  it("'Zur ersten springen' verlässt die Quelltextansicht und wählt die Fehlerzeile", async () => {
    const user = await openJsonl();
    fireEvent.keyDown(window, { key: "u", ctrlKey: true });
    await screen.findByRole("region", { name: "Quelltext" });
    await user.click(screen.getByRole("button", { name: "Zur ersten springen" }));
    await waitFor(() => expect(invalidRows()[0]).toHaveClass("tree-row--selected"));
  });

  it("lädt ein wachsendes Log bei externer Änderung neu (Automatik an: still)", async () => {
    const user = await openJsonl("/fake/sauber.ndjson");
    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    await user.click(screen.getByRole("tab", { name: "Dateien & Start" }));
    await user.click(screen.getByRole("checkbox", { name: /Automatisch neu laden/ }));
    await user.click(screen.getByRole("button", { name: "Schließen" }));
    expect(recordRows()).toHaveLength(2);

    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "stat_file") return { mtimeMs: 2000, size: 999 };
      if (cmd === "read_text_file") {
        return { content: CLEAN_JSONL + '{"c":"CONTROL","msg":"neu"}\n', encoding: "UTF-8", mtimeMs: 2000, size: 999 };
      }
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });
    fireEvent(window, new Event("focus"));

    await waitFor(() => expect(recordRows()).toHaveLength(3));
    expect(screen.queryByText("Datei wurde extern geändert")).not.toBeInTheDocument();
    expect(screen.getByText("Schreibgeschützt (JSONL)")).toBeInTheDocument();
  });

  it("fragt bei externer Änderung (Automatik aus) nach und lädt dann neu", async () => {
    const user = await openJsonl("/fake/sauber.ndjson");
    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "stat_file") return { mtimeMs: 2000, size: 999 };
      if (cmd === "read_text_file") {
        return { content: CLEAN_JSONL + "kaputt\n", encoding: "UTF-8", mtimeMs: 2000, size: 999 };
      }
      if (cmd === "take_pending_open_paths") return [];
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });
    fireEvent(window, new Event("focus"));
    await user.click(await screen.findByRole("button", { name: "Neu laden" }));
    expect(await screen.findByText("Zeile 3: ungültiges JSON")).toBeInTheDocument();
    expect(screen.getByText("1 fehlerhafte Zeile")).toBeInTheDocument();
  });

  it("stellt JSONL-Tabs bei der Sitzungswiederherstellung wieder als JSONL her", async () => {
    localStorage.setItem("jaxel.settings", JSON.stringify({ restoreSession: true }));
    localStorage.setItem("jaxel.session", JSON.stringify({ paths: ["/fake/mongod.log.jsonl"], activePath: "/fake/mongod.log.jsonl" }));
    renderApp();
    expect(await screen.findByText("Schreibgeschützt (JSONL)")).toBeInTheDocument();
    expect(screen.getByText("Zeile 3: ungültiges JSON")).toBeInTheDocument();
  });

  it("bietet bei „Neu“ kein JSONL an", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getAllByRole("button", { name: /Neu(es Dokument)?/ })[0]!);
    expect(screen.queryByText(/JSONL/i)).not.toBeInTheDocument();
  });

  it("verweigert „Speichern unter“ einer XML-Datei mit der Endung .jsonl", async () => {
    const user = await openSampleFile();
    vi.mocked(save).mockResolvedValue("/fake/export.jsonl");
    await user.keyboard("{Control>}{Shift>}s{/Shift}{/Control}");
    expect(await screen.findByText(/JSONL-Dateien kann Jaxel nur ansehen/)).toBeInTheDocument();
    expect(writeCalls()).toHaveLength(0);
    expect(screen.queryByText("Nach JSON konvertieren?")).not.toBeInTheDocument();
  });
});

describe("Format erhalten, Pretty-Print und „Dokument formatieren“", () => {
  function writtenContent(): string | null {
    const call = vi
      .mocked(invoke)
      .mock.calls.filter(([cmd]) => cmd === "write_text_file")
      .at(-1);
    return call ? ((call[1] as { content: string }).content ?? null) : null;
  }
  const tabOf = (name: string): HTMLElement => screen.getByText(name, { selector: ".tab__label" }).closest(".tab")!;

  it("Einstellungsdialog: Pretty-Print ist standardmäßig aus, lässt sich einschalten und wird persistiert", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    await user.click(screen.getByRole("tab", { name: "Speichern" }));
    const box = screen.getByRole("checkbox", { name: "Beim Speichern formatieren (Pretty-Print)" });
    expect(box).not.toBeChecked();
    expect(screen.getByText(/Die Datei bleibt, wie sie war/)).toBeInTheDocument();
    await user.click(box);
    expect(box).toBeChecked();
    expect(JSON.parse(localStorage.getItem("jaxel.settings")!)).toMatchObject({ prettyPrintOnSave: true });
  });

  it("Standard: Strg+S ohne Änderung schreibt JSON byte-identisch (eigenwilliges Layout)", async () => {
    const user = userEvent.setup();
    renderApp();
    vi.mocked(open).mockResolvedValueOnce("/fake/eigenwillig.json");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("eigenwillig.json", { selector: ".tab__label" });
    await user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(writtenContent()).not.toBeNull());
    expect(writtenContent()).toBe(ODD_LAYOUT_JSON);
  });

  it("Pretty-Print an: Strg+S ohne Änderung schreibt die formatierte Fassung, Tab bleibt sauber", async () => {
    localStorage.setItem("jaxel.settings", JSON.stringify({ prettyPrintOnSave: true, indent: 4 }));
    const user = userEvent.setup();
    renderApp();
    vi.mocked(open).mockResolvedValueOnce("/fake/eigenwillig.json");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("eigenwillig.json", { selector: ".tab__label" });
    expect(tabOf("eigenwillig.json")).not.toHaveClass("tab--dirty");
    await user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(writtenContent()).not.toBeNull());
    expect(writtenContent()).toBe('{\n    "name": "Anna",\n    "tags": [\n        1,\n        2,\n        3\n    ]\n}\n');
    expect(tabOf("eigenwillig.json")).not.toHaveClass("tab--dirty");
  });

  it("Menü Bearbeiten → Dokument formatieren: dirty, Strg+Z macht es rückgängig, Strg+Alt+F wirkt wie das Menü", async () => {
    const user = userEvent.setup();
    renderApp();
    vi.mocked(open).mockResolvedValueOnce("/fake/minifiziert.json");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("minifiziert.json", { selector: ".tab__label" });
    expect(tabOf("minifiziert.json")).not.toHaveClass("tab--dirty");

    await user.click(screen.getByRole("menuitem", { name: "Bearbeiten" }));
    await user.click(screen.getByRole("menuitem", { name: /Dokument formatieren/ }));
    expect(tabOf("minifiziert.json")).toHaveClass("tab--dirty");
    await user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(writtenContent()).not.toBeNull());
    expect(writtenContent()).toBe('{\n  "name": "Anna",\n  "tags": [\n    1,\n    2,\n    3\n  ]\n}');
    await waitFor(() => expect(tabOf("minifiziert.json")).not.toHaveClass("tab--dirty"));

    // Zweiter Durchgang per Tastenkürzel an einer frischen Datei: Formatieren, dann Undo.
    cleanup();
    vi.mocked(invoke).mockClear();
    renderApp();
    vi.mocked(open).mockResolvedValueOnce("/fake/minifiziert.json");
    const user2 = userEvent.setup();
    await user2.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("minifiziert.json", { selector: ".tab__label" });
    fireEvent.keyDown(window, { key: "f", code: "KeyF", ctrlKey: true, altKey: true });
    await waitFor(() => expect(tabOf("minifiziert.json")).toHaveClass("tab--dirty"));
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    await waitFor(() => expect(tabOf("minifiziert.json")).not.toHaveClass("tab--dirty"));
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await waitFor(() => expect(writtenContent()).not.toBeNull());
    expect(writtenContent()).toBe(MINIFIED_JSON);
  });

  it("Dokument formatieren ist bei schreibgeschütztem JSONL ausgegraut und das Kürzel wirkt nicht", async () => {
    const user = userEvent.setup();
    renderApp();
    vi.mocked(open).mockResolvedValueOnce("/fake/sauber.ndjson");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("Schreibgeschützt (JSONL)");
    await user.click(screen.getByRole("menuitem", { name: "Bearbeiten" }));
    expect(screen.getByRole("menuitem", { name: /Dokument formatieren/ })).toBeDisabled();
    await user.keyboard("{Escape}");
    fireEvent.keyDown(window, { key: "f", code: "KeyF", ctrlKey: true, altKey: true });
    expect(screen.queryByText(/Dokument formatiert/)).not.toBeInTheDocument();
  });

  it("Quelltextansicht zeigt bei Pretty-Print an die formatierte Fassung", async () => {
    localStorage.setItem("jaxel.settings", JSON.stringify({ prettyPrintOnSave: true, indent: 2 }));
    const user = userEvent.setup();
    renderApp();
    vi.mocked(open).mockResolvedValueOnce("/fake/minifiziert.json");
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("minifiziert.json", { selector: ".tab__label" });
    await user.keyboard("{Control>}u{/Control}");
    await waitFor(() => expect(document.querySelector(".source-view")?.textContent).toContain('"name": "Anna"'));
  });
});

describe("Baum: Einzug folgt der Einrückungs-Einstellung, Zeilennummern", () => {
  const rowOf = (name: string, nth = 0): HTMLElement =>
    screen.getAllByText(name, { selector: ".tree-row__name" })[nth]!.closest(".tree-row") as HTMLElement;
  /** Die Zeilennummer einer Baumzeile ("" = keine). */
  const numberOf = (row: HTMLElement): string | null => row.querySelector(".tree-row__line-number")?.textContent ?? null;
  const withSettings = (settings: Record<string, unknown>): void =>
    localStorage.setItem("jaxel.settings", JSON.stringify(settings));

  it("Einzug je Ebene: 2 Zeichen (Standard), 5 Zeichen, Tabulator = 4", async () => {
    for (const [indent, chars] of [[undefined, 2], [5, 5], ["tab", 4]] as const) {
      localStorage.clear();
      localStorage.setItem("jaxel.locale", "de");
      if (indent !== undefined) withSettings({ indent });
      const user = await openSampleFile();
      await user.click(screen.getAllByText("person")[0]!); // aufklappen
      const person = rowOf("person");
      const name = rowOf("name");
      expect(indentPx(name) - indentPx(person), `indent ${String(indent)}`).toBeCloseTo(chars * chPx(person), 0);
      cleanup();
    }
  });

  it("Zeilennummern sind standardmäßig aus; der Ansicht-Menüeintrag schaltet sie um und merkt sich das", async () => {
    const user = await openSampleFile();
    expect(document.querySelector(".tree-row__line-number")).toBeNull();

    await user.click(screen.getByRole("menuitem", { name: "Ansicht" }));
    const entry = screen.getByRole("menuitemcheckbox", { name: /Zeilennummern im Baum/ });
    expect(entry).toHaveAttribute("aria-checked", "false");
    await user.click(entry);
    expect(document.querySelector(".tree-row__line-number")).not.toBeNull();
    expect(JSON.parse(localStorage.getItem("jaxel.settings")!)).toMatchObject({ showTreeLineNumbers: true });

    await user.click(screen.getByRole("menuitem", { name: "Ansicht" }));
    expect(screen.getByRole("menuitemcheckbox", { name: /Zeilennummern im Baum/ })).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("menuitemcheckbox", { name: /Zeilennummern im Baum/ }));
    expect(document.querySelector(".tree-row__line-number")).toBeNull();
  });

  it("Einstellungsdialog: Schalter 'Zeilennummern im Baum anzeigen'", async () => {
    const user = await openSampleFile();
    await clickMenuItem(user, "Extras", "Einstellungen");
    await user.click(screen.getByRole("tab", { name: "Baum" }));
    await user.click(screen.getByRole("checkbox", { name: "Zeilennummern im Baum anzeigen" }));
    expect(document.querySelector(".tree-row__line-number")).not.toBeNull();
  });

  it("XML: Dateizeile, in der der Knoten beginnt", async () => {
    withSettings({ showTreeLineNumbers: true });
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!);
    expect(numberOf(rowOf("catalog"))).toBe("2");
    expect(numberOf(rowOf("person", 0))).toBe("3");
    expect(numberOf(rowOf("name", 0))).toBe("4");
    expect(numberOf(rowOf("city", 0))).toBe("5");
    expect(numberOf(rowOf("person", 1))).toBe("7");
  });

  it("JSON: Zeile des Werts; die synthetische Wurzel $root trägt die Zeile ihres Werts", async () => {
    withSettings({ showTreeLineNumbers: true });
    vi.mocked(open).mockResolvedValueOnce("/fake/eigenwillig.json");
    renderApp();
    await userEvent.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("$root", { selector: ".tree-row__name" });
    expect(numberOf(rowOf("$root"))).toBe("1");
    await userEvent.click(rowOf("$root"));
    expect(numberOf(rowOf("name"))).toBe("2");
    expect(numberOf(rowOf("tags", 0))).toBe("3");
    cleanup();
    const user = await openSampleFile("/fake/sample.json");
    await user.click(screen.getByText("catalog"));
    expect(numberOf(rowOf("catalog"))).toBe("2");
    await user.click(screen.getByText("person"));
    expect(numberOf(rowOf("person"))).toBe("3");
  });

  it("JSONL: Dateizeile des Datensatzes inkl. Leer- und Fehlerzeilen, Wurzel ohne Nummer", async () => {
    withSettings({ showTreeLineNumbers: true });
    vi.mocked(open).mockResolvedValueOnce("/fake/mongod.log.jsonl");
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getAllByRole("button", { name: "Datei öffnen…" })[0]!);
    await screen.findByText("Schreibgeschützt (JSONL)");
    const numbers = Array.from(document.querySelectorAll<HTMLElement>(".tree-row")).map((row) => numberOf(row));
    // Wurzel (leer), Datensätze in Zeile 1 und 2, defekte Zeile 3, Datensatz nach der Leerzeile in Zeile 5
    expect(numbers).toEqual(["", "1", "2", "3", "5"]);
  });

  it("Gutter wird mit der Ziffernzahl breiter", async () => {
    withSettings({ showTreeLineNumbers: true });
    await openSampleFile(); // 11 Zeilen: 2 Ziffern
    const row = rowOf("catalog");
    const width = row.querySelector<HTMLElement>(".tree-row__line-number")!.getBoundingClientRect().width;
    expect(width).toBeCloseTo(2 * chPx(row) + 14, 0);
  });

  it("neue Knoten und ihre Vorfahren zeigen keine Nummer bis zum Speichern; unveränderte behalten sie", async () => {
    withSettings({ showTreeLineNumbers: true });
    const user = await openSampleFile();
    await user.click(screen.getAllByText("person")[0]!);
    await user.click(screen.getByText("Anna"));
    fireEvent.keyDown(window, { key: "+", ctrlKey: true });
    const input = screen.getByDisplayValue("node");
    await user.clear(input);
    await user.type(input, "extra");
    await user.keyboard("{Enter}");

    expect(numberOf(rowOf("extra"))).toBe(""); // neu: keine Position in der Datei
    expect(numberOf(rowOf("person", 0))).toBe(""); // Vorfahre einer Änderung: Bytebereich entfernt
    expect(numberOf(rowOf("catalog"))).toBe("");
    expect(numberOf(rowOf("city", 0))).toBe("5"); // unverändert
    expect(numberOf(rowOf("person", 1))).toBe("7");

    vi.mocked(invoke).mockImplementation(async (cmd: unknown) => {
      if (cmd === "take_pending_open_paths") return [];
      if (cmd === "write_text_file") return { mtimeMs: 2000, size: 100 };
      throw new Error(`unerwarteter invoke-Aufruf: ${String(cmd)}`);
    });
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await waitFor(() => expect(numberOf(rowOf("extra"))).toMatch(/^\d+$/));
    // Nach dem Speichern sind alle Bereiche wieder frisch: extra liegt direkt hinter name (Zeile 5).
    expect(numberOf(rowOf("extra"))).toBe("5");
    expect(numberOf(rowOf("city", 0))).toBe("6");
    expect(numberOf(rowOf("catalog"))).toBe("2");
  });
});
