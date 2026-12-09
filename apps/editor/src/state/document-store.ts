import { useState, useSyncExternalStore } from "react";
import { getJaxelHost } from "../host.js";
import { Workspace, type OpenDocumentState, type TabState, type WorkspaceHost } from "./workspace.js";

/**
 * React adapter for the `Workspace` (every open document and tab, see workspace.ts): one
 * workspace per mounted App, rendered through `useSyncExternalStore`. All behaviour lives in the
 * workspace; this hook only exposes its snapshot plus the derived active tab/document.
 */
export function useJaxelDocuments(host: WorkspaceHost = getJaxelHost(), defaultIndent?: string, prettyPrint?: boolean): Pick<
  Workspace,
  | "openFile"
  | "saveFile"
  | "saveFileAs"
  | "convertSaveAs"
  | "newDocument"
  | "closeTab"
  | "closeTabs"
  | "planClose"
  | "reorderTabs"
  | "activate"
  | "openFocusTab"
  | "retargetFocusTab"
  | "acknowledgeExternalChange"
  | "acknowledgeSaved"
  | "newDocumentFromClipboard"
  | "reloadFile"
> & {
  docs: OpenDocumentState[];
  tabs: TabState[];
  activeTab: TabState | null;
  activeDoc: OpenDocumentState | null;
  revision: number;
} {
  const [workspace] = useState(() => new Workspace(host));
  // Idempotent assignment of a plain value (no subscription involved): the workspace reads it
  // lazily when it serializes, so it is always the setting as of the current render.
  if (defaultIndent !== undefined) workspace.setDefaultIndent(defaultIndent);
  if (prettyPrint !== undefined) workspace.setPrettyPrint(prettyPrint);
  const snapshot = useSyncExternalStore(workspace.subscribe, workspace.getSnapshot);
  const { tab: activeTab, doc: activeDoc } = Workspace.active(snapshot);
  return {
    docs: snapshot.docs,
    tabs: snapshot.tabs,
    activeTab,
    activeDoc,
    revision: snapshot.revision,
    openFile: workspace.openFile,
    saveFile: workspace.saveFile,
    saveFileAs: workspace.saveFileAs,
    convertSaveAs: workspace.convertSaveAs,
    newDocument: workspace.newDocument,
    newDocumentFromClipboard: workspace.newDocumentFromClipboard,
    closeTab: workspace.closeTab,
    closeTabs: workspace.closeTabs,
    planClose: workspace.planClose,
    reorderTabs: workspace.reorderTabs,
    activate: workspace.activate,
    openFocusTab: workspace.openFocusTab,
    retargetFocusTab: workspace.retargetFocusTab,
    acknowledgeExternalChange: workspace.acknowledgeExternalChange,
    acknowledgeSaved: workspace.acknowledgeSaved,
    reloadFile: workspace.reloadFile,
  };
}
