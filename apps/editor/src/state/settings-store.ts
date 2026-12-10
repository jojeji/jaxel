import { useCallback, useState } from "react";
import { normalizeRecentFilesLimit, trimRecentFiles, RECENT_FILES_LIMIT_DEFAULT } from "./local-prefs.js";

export type Theme = "light" | "dark" | "nordlicht" | "tanne" | "terrakotta" | "kobalt" | "kontrast";
/** "windows" (separate OS windows per document) is tracked but not yet implemented — see
 * docs/entscheidungen.md #5 and docs/status.md. The setting exists so it isn't forgotten and
 * so the UI can show it as a clearly-labeled "coming later" option instead of hiding it. */
export type WindowMode = "tabs" | "windows";

/** Einrückung neuer/geänderter Knoten beim Speichern: 1–8 Leerzeichen oder Tabulator
 * (docs/entscheidungen.md "Einrückung einstellbar, aus Datei erkannt"). */
export type IndentSetting = number | "tab";
export const INDENT_MIN = 1;
export const INDENT_MAX = 8;
export const INDENT_DEFAULT: IndentSetting = 2;

/** Anything out of range or of the wrong type (hand-edited storage) falls back to the default. */
export function normalizeIndent(value: unknown): IndentSetting {
  if (value === "tab") return "tab";
  return typeof value === "number" && Number.isInteger(value) && value >= INDENT_MIN && value <= INDENT_MAX
    ? value
    : INDENT_DEFAULT;
}

/** Width of one tree level in characters of the editor font: the setting's width, a tab counts 4
 * (docs/entscheidungen.md "2026-12-10 — Grilling: Baum-Einzug, Kindanzahl, Zeilennummern im Baum"). */
export const TAB_INDENT_CHARS = 4;
export function indentChars(setting: IndentSetting): number {
  return setting === "tab" ? TAB_INDENT_CHARS : setting;
}

/** The indentation unit text the setting stands for. */
export function indentString(setting: IndentSetting): string {
  return setting === "tab" ? "\t" : " ".repeat(setting);
}

export interface Settings {
  theme: Theme;
  windowMode: WindowMode;
  /** Filter mode in the search panel: also keep the whole subtree below a match visible. */
  filterIncludesSubtree: boolean;
  /** External-change detection (docs/entscheidungen.md 2026-07-18 #4): when a document changed
   * on disk since it was loaded and there are no unsaved local edits, reload automatically
   * instead of asking. Default off (ask every time) — this NEVER applies while local edits
   * are unsaved, regardless of this setting. */
  autoReloadOnExternalChange: boolean;
  /** Reopen the previous session's tabs on startup (AP12). The session itself is always
   * recorded (cheap, local) — this only gates the restore. */
  restoreSession: boolean;
  /** Trefferliste im Suchpanel: zeigt Namespace-Praefixe (vor dem ":") in Pfad- und
   * Namensspalten an. Default aus (Praefixe ausgeblendet) — betrifft nur diese Anzeige,
   * nicht die Suche selbst, nicht Baum/Attribute-Panel. */
  searchShowNamespaces: boolean;
  /** Baum: markiert Knoten, die seit der letzten Speicherung geändert/neu sind, und zeigt
   * gelöschte Knoten als Tombstone-Zeile (siehe CONTEXT.md "Änderungsmarker"/"Tombstone").
   * Default aus — reine Zusatzanzeige, ändert nichts am Modell/Speichern. */
  showTreeChangeMarkers: boolean;
  /** Programmstart: Fenster maximiert öffnen (Taskleiste bleibt sichtbar). Wirkt beim Start der
   * Standalone-App; im VS-Code-Modus ohne Wirkung. */
  startMaximized: boolean;
  editorFontSize: number;
  showAttributesPanel: boolean;
  recentFilesLimit: number;
  /** Einrückung für neue Dokumente, Konvertierung, Dateien ohne erkennbare Einrückung (XML) und —
   * wenn gewünscht — das Formatieren ganzer Dateien (Pretty-Print beim Speichern, Befehl „Dokument
   * formatieren“). Eine in der Datei erkannte Einrückung hat sonst Vorrang für geänderte Knoten. */
  indent: IndentSetting;
  /** "Beim Speichern formatieren (Pretty-Print)": Speichern schreibt die ganze Datei voll formatiert
   * mit `indent`, egal wie sie vorher aussah. Standard aus = das Format der Datei bleibt erhalten
   * (docs/entscheidungen.md "Format erhalten, Pretty-Print als Option und Befehl"). */
  prettyPrintOnSave: boolean;
  /** Baum: schmale Spalte mit der Dateizeile, in der der Knoten beginnt. Standard aus. */
  showTreeLineNumbers: boolean;
}

export const EDITOR_FONT_SIZE_MIN = 10;
export const EDITOR_FONT_SIZE_MAX = 20;
export const EDITOR_FONT_SIZE_DEFAULT = 12;

/** Strg+Mausrad: eine Rasterstufe (1 px) pro Rastung, begrenzt auf den Bereich des Reglers. */
export function zoomEditorFontSize(current: number, direction: "in" | "out"): number {
  const next = current + (direction === "in" ? 1 : -1);
  return Math.min(EDITOR_FONT_SIZE_MAX, Math.max(EDITOR_FONT_SIZE_MIN, next));
}

const STORAGE_KEY = "jaxel.settings";
const DEFAULTS: Settings = {
  theme: "light",
  windowMode: "tabs",
  filterIncludesSubtree: false,
  autoReloadOnExternalChange: false,
  restoreSession: true,
  searchShowNamespaces: false,
  showTreeChangeMarkers: false,
  startMaximized: false,
  editorFontSize: EDITOR_FONT_SIZE_DEFAULT,
  showAttributesPanel: true,
  recentFilesLimit: RECENT_FILES_LIMIT_DEFAULT,
  indent: INDENT_DEFAULT,
  prettyPrintOnSave: false,
  showTreeLineNumbers: false,
};

function load(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const loaded = { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) };
    return {
      ...loaded,
      recentFilesLimit: normalizeRecentFilesLimit(loaded.recentFilesLimit),
      indent: normalizeIndent(loaded.indent),
    };
  } catch {
    return DEFAULTS;
  }
}

export function useSettings(): { settings: Settings; setSettings: (patch: Partial<Settings>) => void } {
  const [settings, setSettingsState] = useState<Settings>(load);

  const setSettings = useCallback((patch: Partial<Settings>) => {
    setSettingsState((prev) => {
      const next = {
        ...prev,
        ...patch,
        ...(patch.recentFilesLimit === undefined
          ? {}
          : { recentFilesLimit: normalizeRecentFilesLimit(patch.recentFilesLimit) }),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      if (patch.recentFilesLimit !== undefined) trimRecentFiles(next.recentFilesLimit);
      return next;
    });
  }, []);

  return { settings, setSettings };
}
