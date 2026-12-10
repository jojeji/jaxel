import type { TreeActionKind } from "@jaxel/core";

/**
 * App-Aktionen (CONTEXT.md): everything the user can trigger from more than one place —
 * keyboard, menu bar, context menu, toolbar. Not to be confused with a `Command` (one undoable
 * mutation on the CommandBus). One entry per action: its label, the shortcut shown next to it,
 * and when it is enabled. Every entry point reads from here, so a label, a shortcut hint or an enabled rule
 * cannot differ between, say, the menu bar and the context menu (docs/entscheidungen.md
 * 2026-09-25). What an action actually does stays with App.tsx (`runAction`), which owns the
 * React state it writes.
 *
 * Actions with only one entry point (open log, about, the arrow keys, F2) are not listed:
 * there is nothing that could drift.
 */
export type AppActionId =
  | "newDocument"
  | "newFromClipboard"
  | "openFile"
  | "save"
  | "saveAs"
  | "undo"
  | "redo"
  | "formatDocument"
  | "addChild"
  | "addSibling"
  | "duplicate"
  | "delete"
  | "copyPathFull"
  | "copyName"
  | "copyPath"
  | "copyPathStatic"
  | "copyNode"
  | "pasteNode"
  | "expandAll"
  | "collapseAll"
  | "search"
  | "toggleSourceView"
  | "toggleAttributesPanel"
  | "toggleTreeLineNumbers"
  | "toggleFullscreen"
  | "settings";

/** What the enabled rules may look at — plain values, so the table is testable in Node. */
export interface ActionContext {
  hasDocument: boolean;
  /** Running as a VS Code editor: VS Code owns opening, creating and "save as". */
  embedded: boolean;
  selectionCount: number;
  /** At least one selected node has a name that "Bezeichner kopieren" can copy (not a comment). */
  selectionHasName: boolean;
  canUndo: boolean;
  canRedo: boolean;
  /** A modal dialog is on screen: nothing behind it may run (docs/entscheidungen.md 2026-07-21 —
   * e.g. Strg+S behind the reload question would overwrite the external version unasked). */
  modalOpen: boolean;
  /** The active document is view-only (JSONL): no saving, no undo/redo — the tree actions are
   * blocked separately by core (`treeActionBlocked`). */
  readOnly: boolean;
  /** Whether @jaxel/core's tree-actions blocks this Baumaktion on the current selection. */
  treeActionBlocked: (kind: TreeActionKind) => boolean;
  /** The active tab shows its Quelltextansicht: no rows, so nothing that works on the tree. */
  sourceView: boolean;
}

/** The locale-dependent key names a shortcut hint is built from. */
export interface KeyNames {
  ctrl: string;
  delete: string;
}

export interface ActionSpec {
  /** i18n key of the label. */
  labelKey: string;
  shortcut?: (keys: KeyNames) => string;
  enabled: (context: ActionContext) => boolean;
}

const always = (): boolean => true;
const editable = (context: ActionContext): boolean => context.hasDocument && !context.readOnly;
const withDocument = (context: ActionContext): boolean => context.hasDocument;
/** Path copies describe one node; with several selected there is no single path. */
const oneSelected = (context: ActionContext): boolean => context.selectionCount === 1;
/** Needs the tree on screen (expanding, searching rows) — not while the source is shown. */
const treeShown = (context: ActionContext): boolean => context.hasDocument && !context.sourceView;

export const ACTIONS: Record<AppActionId, ActionSpec> = {
  newDocument: { labelKey: "welcome.newDocument", shortcut: (k) => `${k.ctrl}+N`, enabled: (c) => !c.embedded },
  newFromClipboard: {
    labelKey: "welcome.newFromClipboard",
    shortcut: (k) => `${k.ctrl}+Shift+V`,
    enabled: (c) => !c.embedded,
  },
  openFile: { labelKey: "welcome.openFile", shortcut: (k) => `${k.ctrl}+O`, enabled: (c) => !c.embedded },
  save: { labelKey: "welcome.save", shortcut: (k) => `${k.ctrl}+S`, enabled: editable },
  saveAs: {
    labelKey: "menuBar.saveAs",
    shortcut: (k) => `${k.ctrl}+Shift+S`,
    enabled: (c) => editable(c) && !c.embedded,
  },
  undo: { labelKey: "menuBar.undo", shortcut: (k) => `${k.ctrl}+Z`, enabled: (c) => !c.readOnly && c.canUndo },
  redo: { labelKey: "menuBar.redo", shortcut: (k) => `${k.ctrl}+Y`, enabled: (c) => !c.readOnly && c.canRedo },
  // Whole document, one undo step; also from the source view (it needs no tree rows).
  formatDocument: { labelKey: "menuBar.formatDocument", shortcut: (k) => `${k.ctrl}+Alt+F`, enabled: editable },
  addChild: {
    labelKey: "toolbar.addChild",
    shortcut: (k) => `${k.ctrl}+Shift++`,
    enabled: (c) => c.hasDocument && !c.treeActionBlocked("add-child"),
  },
  addSibling: {
    labelKey: "shortcut.addSibling",
    shortcut: (k) => `${k.ctrl}++`,
    enabled: (c) => c.hasDocument && !c.treeActionBlocked("add-sibling"),
  },
  duplicate: {
    labelKey: "toolbar.duplicate",
    shortcut: (k) => `${k.ctrl}+D`,
    enabled: (c) => c.hasDocument && !c.treeActionBlocked("duplicate"),
  },
  delete: {
    labelKey: "toolbar.delete",
    shortcut: (k) => k.delete,
    enabled: (c) => c.hasDocument && !c.treeActionBlocked("delete"),
  },
  copyPathFull: { labelKey: "toolbar.copyPathFull", shortcut: (k) => `${k.ctrl}+Shift+C`, enabled: oneSelected },
  // Names, one per line; nameless nodes (comments) are skipped, so a single one disables it.
  copyName: { labelKey: "menu.copyName", shortcut: (k) => `${k.ctrl}+Alt+C`, enabled: (c) => c.selectionHasName },
  copyPath: { labelKey: "toolbar.copyPath", enabled: oneSelected },
  copyPathStatic: { labelKey: "toolbar.copyPathStatic", enabled: oneSelected },
  // Copies every selected subtree, one fragment each — works with a multi-selection.
  copyNode: { labelKey: "menu.copyNode", shortcut: (k) => `${k.ctrl}+C`, enabled: (c) => c.selectionCount > 0 },
  pasteNode: {
    labelKey: "menu.pasteNode",
    shortcut: (k) => `${k.ctrl}+V`,
    enabled: (c) => c.hasDocument && !c.treeActionBlocked("paste"),
  },
  expandAll: { labelKey: "menuBar.expandAll", shortcut: () => "NumPad *", enabled: treeShown },
  collapseAll: { labelKey: "menuBar.collapseAll", shortcut: () => "NumPad /", enabled: treeShown },
  search: { labelKey: "toolbar.search", shortcut: (k) => `${k.ctrl}+F`, enabled: treeShown },
  toggleSourceView: { labelKey: "menuBar.sourceView", shortcut: (k) => `${k.ctrl}+U`, enabled: withDocument },
  toggleAttributesPanel: {
    labelKey: "settings.showAttributesPanel",
    shortcut: (k) => `${k.ctrl}+Alt+A`,
    enabled: always,
  },
  // Treeless source view has its own line numbers, so the toggle only makes sense with the tree.
  toggleTreeLineNumbers: { labelKey: "menuBar.treeLineNumbers", enabled: treeShown },
  // Real full screen belongs to the standalone window; VS Code owns its own.
  toggleFullscreen: { labelKey: "menuBar.fullscreen", shortcut: () => "F11", enabled: (c) => !c.embedded },
  settings: { labelKey: "toolbar.settings", enabled: always },
};

export function isActionEnabled(id: AppActionId, context: ActionContext): boolean {
  return !context.modalOpen && ACTIONS[id].enabled(context);
}
