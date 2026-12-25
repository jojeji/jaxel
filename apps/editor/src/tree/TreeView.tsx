import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  isInsideComment,
  looksLikeBase64,
  type ChangeSet,
  type DropPosition,
  type Tombstone,
  type TreeLineLookup,
} from "@jaxel/core";
import { useI18n } from "../i18n/index.js";
import { withTombstones, type DisplayRow, type TreeRow } from "./flatten.js";
import { computeDropAllowed, positionFromRatio } from "./dnd.js";
import { selectModifierOf, type SelectModifier } from "./selection.js";

const ROW_HEIGHT = 22;
const MAX_ROW_HEIGHT = ROW_HEIGHT * 4;
const OVERSCAN = 8;
/** Blank scrollable tail below the final row. Overlay-style horizontal scrollbars (notably
 * WebKitGTK) otherwise cover that row because the virtual spacer ends at its exact bottom. */
const BOTTOM_SCROLL_CLEARANCE = ROW_HEIGHT;

export type { DropPosition };
export type EditingField = { nodeId: string; field: "name" | "value" };

interface DropTarget {
  rowId: string;
  position: DropPosition;
}

/** Ghost opacity while dragging a row — the native browser/WebKitGTK drag image is often
 * near-opaque, which hides the insert-line/drop-target highlight underneath the cursor. */
const DRAG_GHOST_OPACITY = "0.5";

/**
 * Replaces the native (often opaque) drag ghost with a translucent clone of the row, so the
 * drop indicator underneath the cursor stays visible while dragging. The clone hangs off
 * document.body for one tick — tests that count rows must scope their query to `.tree-view`.
 * No-op in environments without `setDragImage`.
 */
function setDragGhost(event: React.DragEvent): void {
  if (typeof event.dataTransfer.setDragImage !== "function") return;
  const original = event.currentTarget as HTMLElement;
  const rect = original.getBoundingClientRect();
  const clone = original.cloneNode(true) as HTMLElement;
  clone.style.position = "fixed";
  clone.style.top = "-9999px";
  clone.style.left = "-9999px";
  clone.style.width = `${rect.width}px`;
  clone.style.height = `${rect.height}px`;
  clone.style.opacity = DRAG_GHOST_OPACITY;
  clone.style.pointerEvents = "none";
  document.body.appendChild(clone);
  event.dataTransfer.setDragImage(clone, event.clientX - rect.left, event.clientY - rect.top);
  window.setTimeout(() => document.body.removeChild(clone), 0);
}

/** What a tab's tree remembers while it is not on screen. Owned by App (one per tab) and written by
 * TreeView directly: none of it needs a re-render of its own. */
export interface TreeViewMemory {
  scrollTop: number;
  /** Measured heights of wrapped rows — without them the same scrollTop would show other rows. */
  rowHeights: Map<string, number>;
  /** Which `revealNodeId` was already scrolled to (or confirmed already visible) — without this,
   * the reveal effect's `rows` dependency (needed so it can retry once an ancestor finishes
   * expanding, see below) would also make it re-fire and yank the scroll back to a long-stale
   * revealNodeId on ANY later, unrelated tree change (e.g. collapsing a distant node), not just
   * when a new reveal is actually requested. */
  handledRevealNodeId: string | null;
}

export function createTreeViewMemory(): TreeViewMemory {
  return { scrollTop: 0, rowHeights: new Map(), handledRevealNodeId: null };
}

interface TreeViewProps {
  /** The shown tab's memory; another object means another tab, whose position is then restored. */
  memory?: TreeViewMemory;
  /**
   * Already-flattened visible rows. Expanded/collapsed state (and filter mode) live in
   * App, which computes this list — TreeView only virtualizes and renders it.
   */
  rows: TreeRow[];
  expanded: ReadonlySet<string>;
  /** Every selected node's id — a single selection is just the one-element case. */
  selectedIds: ReadonlySet<string>;
  onToggle: (row: TreeRow) => void;
  /** `modifier` carries the click's Ctrl/Shift gesture; App owns what each one means. */
  onSelect: (row: TreeRow, modifier: SelectModifier) => void;
  editingField: EditingField | null;
  onStartEditName: (row: TreeRow) => void;
  onStartEditValue: (row: TreeRow) => void;
  onCommitEdit: (row: TreeRow, field: "name" | "value", newText: string) => void;
  onCancelEdit: () => void;
  /** Right-click on a row. App decides what it does to the selection (keep a multi-selection
   * the row belongs to, otherwise collapse onto this row) — TreeView does not preselect. */
  onRowContextMenu: (row: TreeRow, x: number, y: number) => void;
  /** Drag&drop move; validity (own subtree etc.) is pre-checked here in TreeView. */
  onMoveNode: (source: TreeRow, target: TreeRow, position: DropPosition) => void;
  /** Click on the "base64" badge of a row whose value looks like base64 content. The
   * heuristic runs only for the rows actually rendered (virtualization), so huge documents
   * pay nothing for it. */
  onDecodeBase64: (row: TreeRow) => void;
  /**
   * When set (e.g. by "next search match" or keyboard navigation), scrolls this node's
   * row into view. Expanding its ancestors is App's job (it owns the expanded set).
   */
  revealNodeId?: string | null;
  /** Optional change markers/tombstones (Settings: "Baum" toggle, default off) — see
   * @jaxel/core computeChanges, CONTEXT.md "Änderungsmarker"/"Tombstone". `null` renders the
   * plain tree with no markers at all (the common case). */
  changes?: ChangeSet | null;
  /** A view-only document (JSONL): no inline editing, no drag&drop. */
  readOnly?: boolean;
  /** Width of one tree level in characters of the editor font (the "Einrückung" setting; a tab
   * counts 4). The ONE source of the tree's indentation: it is set as `--tree-indent-chars` on the
   * container, and every indent calculation in styles.css (row padding, drop indicator) reads it. */
  indentChars?: number;
  /** Line-number gutter (docs/entscheidungen.md "2026-12-10 — Grilling: Baum-Einzug, Kindanzahl,
   * Zeilennummern im Baum"): the file line a row's node starts on, `null` for a node without a
   * position in the file text. Absent: no gutter. */
  lineNumbers?: TreeLineLookup | null;
}

const DEFAULT_INDENT_CHARS = 2;

/**
 * Virtualized tree: only rows within the scrolled viewport (plus a small overscan) are
 * mounted, so this stays responsive for documents with tens/hundreds of thousands of nodes.
 */
export function TreeView({
  memory: tabMemory,
  rows,
  expanded,
  selectedIds,
  onToggle,
  onSelect,
  editingField,
  onStartEditName,
  onStartEditValue,
  onCommitEdit,
  onCancelEdit,
  onRowContextMenu,
  onMoveNode,
  onDecodeBase64,
  revealNodeId,
  changes = null,
  readOnly = false,
  indentChars = DEFAULT_INDENT_CHARS,
  lineNumbers = null,
}: TreeViewProps): React.ReactElement {
  const displayRows = useMemo(() => withTombstones(rows, changes), [rows, changes]);
  const containerRef = useRef<HTMLDivElement>(null);
  const [ownMemory] = useState(createTreeViewMemory);
  const memory = tabMemory ?? ownMemory;
  // The position belongs to one memory (tab). For another one it is read from there, so the first
  // render after a tab switch already shows the right rows — without a second pass, which would
  // compute the row lists below twice (noticeable with 100,000 rows).
  const [scroll, setScroll] = useState({ memory, top: memory.scrollTop });
  const scrollTop = scroll.memory === memory ? scroll.top : memory.scrollTop;
  function setScrollTop(next: number | ((current: number) => number)): void {
    setScroll((previous) => {
      const current = previous.memory === memory ? previous.top : memory.scrollTop;
      const top = typeof next === "function" ? next(current) : next;
      return previous.memory === memory && previous.top === top ? previous : { memory, top };
    });
  }
  const [viewportHeight, setViewportHeight] = useState(0);
  const [dragRowId, setDragRowId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [rowHeightsRevision, setRowHeightsRevision] = useState(0);
  /** Set right before a toggle changes `rows`' length (expand/collapse adds/removes rows
   * below the toggled node) — the layout effect below then re-anchors scroll so the toggled
   * row stays at the same viewport pixel it was at, instead of drifting when the browser
   * clamps scrollTop to the new (shorter/taller) content height. */
  const scrollAnchorRef = useRef<{ nodeId: string; offsetInViewport: number } | null>(null);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setViewportHeight(entry.contentRect.height);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (containerRef.current) containerRef.current.scrollTop = memory.scrollTop;
  }, [memory]);

  useLayoutEffect(() => {
    const anchor = scrollAnchorRef.current;
    if (!anchor) return;
    scrollAnchorRef.current = null;
    const newIndex = displayRows.findIndex((item) => item.kind === "node" && item.row.node.id === anchor.nodeId);
    if (newIndex === -1) return; // toggled row itself no longer visible (e.g. an ancestor collapsed too)
    const newScrollTop = Math.max(0, (offsets[newIndex] ?? 0) - anchor.offsetInViewport);
    if (containerRef.current) containerRef.current.scrollTop = newScrollTop;
    setScrollTop(newScrollTop);
  }, [displayRows]);

  useEffect(() => {
    if (!revealNodeId) {
      memory.handledRevealNodeId = null;
      return;
    }
    if (revealNodeId === memory.handledRevealNodeId) return; // already satisfied this reveal request
    const index = displayRows.findIndex((item) => item.kind === "node" && item.row.node.id === revealNodeId);
    if (index === -1) return; // ancestors not expanded yet in this pass; the next effect run will catch it
    memory.handledRevealNodeId = revealNodeId; // don't re-center again on later, unrelated rows changes
    setScrollTop((current) => {
      const rowTop = offsets[index] ?? 0;
      const rowHeight = memory.rowHeights.get(revealNodeId) ?? ROW_HEIGHT;
      const next = rowTop < current
        ? rowTop
        : rowTop + rowHeight > current + viewportHeight
          ? rowTop + rowHeight - viewportHeight
          : current;
      if (next !== current && containerRef.current) containerRef.current.scrollTop = next;
      return next;
    });
  }, [memory, revealNodeId, displayRows, viewportHeight]);

  const rowKey = (item: DisplayRow): string => item.kind === "tombstone" ? `tombstone-${item.tombstone.id}` : item.row.node.id;
  const offsets = useMemo(() => {
    const result = [0];
    for (const item of displayRows) {
      result.push(result[result.length - 1]! + (memory.rowHeights.get(rowKey(item)) ?? ROW_HEIGHT));
    }
    return result;
    // rowHeightsRevision invalidates the prefix sums after a visible row is measured.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayRows, rowHeightsRevision]);
  const totalHeight = offsets[offsets.length - 1] ?? 0;
  const bottomClearance = displayRows.length > 0
    ? memory.rowHeights.get(rowKey(displayRows[displayRows.length - 1]!)) ?? ROW_HEIGHT
    : 0;
  function indexAtOffset(offset: number): number {
    let low = 0;
    let high = displayRows.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if ((offsets[middle + 1] ?? 0) <= offset) low = middle + 1;
      else high = middle;
    }
    return Math.min(low, Math.max(0, displayRows.length - 1));
  }
  const startIndex = displayRows.length === 0 ? 0 : Math.max(0, indexAtOffset(scrollTop) - OVERSCAN);
  const endIndex = displayRows.length === 0 ? 0 : Math.min(displayRows.length, indexAtOffset(scrollTop + viewportHeight) + OVERSCAN + 1);
  const visibleRows = displayRows.slice(startIndex, endIndex);
  function setRowHeight(id: string, height: number): void {
    const next = Math.max(ROW_HEIGHT, Math.min(MAX_ROW_HEIGHT, Math.ceil(height)));
    if (memory.rowHeights.get(id) === next) return;
    memory.rowHeights.set(id, next);
    setRowHeightsRevision((revision) => revision + 1);
  }

  const dragRow = dragRowId ? (rows.find((row) => row.node.id === dragRowId) ?? null) : null;

  function dropAllowed(target: TreeRow, position: DropPosition): boolean {
    return dragRow !== null && computeDropAllowed(dragRow.node, target, position);
  }

  function handleDragOver(row: TreeRow, event: React.DragEvent): void {
    if (!dragRow) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = rect.height > 0 ? (event.clientY - rect.top) / rect.height : 0.5;
    const position: DropPosition = positionFromRatio(ratio);
    if (!dropAllowed(row, position)) {
      setDropTarget(null);
      return;
    }
    event.preventDefault(); // allows the drop
    event.dataTransfer.dropEffect = "move";
    setDropTarget((current) =>
      current?.rowId === row.node.id && current.position === position
        ? current
        : { rowId: row.node.id, position },
    );
  }

  function handleDrop(row: TreeRow, event: React.DragEvent): void {
    event.preventDefault();
    const source = dragRow;
    const target = dropTarget;
    setDragRowId(null);
    setDropTarget(null);
    if (!source || !target || target.rowId !== row.node.id) return;
    if (!dropAllowed(row, target.position)) return;
    onMoveNode(source, row, target.position);
  }

  // One source for the indentation (and the gutter width): CSS variables on the container, read by
  // the `.tree-row` rules. `ch` there is the editor font's, so both follow Ctrl+wheel zoom.
  const treeStyle = {
    "--tree-indent-chars": indentChars,
    ...(lineNumbers ? { "--tree-gutter-width": `calc(${String(lineNumbers.lineCount).length}ch + 14px)` } : {}),
  } as React.CSSProperties;

  return (
    <div
      ref={containerRef}
      className="tree-view"
      style={treeStyle}
      onScroll={(event) => {
        memory.scrollTop = event.currentTarget.scrollTop;
        setScrollTop(memory.scrollTop);
      }}
    >
      <div
        className="tree-view__spacer"
        style={{
          height:
            totalHeight +
            (displayRows.length > 0 ? Math.max(BOTTOM_SCROLL_CLEARANCE, bottomClearance) : 0),
        }}
      >
        {visibleRows.map((item, i) => {
          const absoluteIndex = startIndex + i;
          const top = offsets[absoluteIndex] ?? 0;
          if (item.kind === "tombstone") {
            return (
              <TombstoneRowView
                key={`tombstone-${item.tombstone.id}`}
                tombstone={item.tombstone}
                depth={item.depth}
                top={top}
                height={memory.rowHeights.get(`tombstone-${item.tombstone.id}`) ?? ROW_HEIGHT}
              />
            );
          }
          const row = item.row;
          function handleToggle(): void {
            scrollAnchorRef.current = { nodeId: row.node.id, offsetInViewport: top - scrollTop };
            onToggle(row);
          }
          return (
            <TreeRowView
              key={row.node.id}
              row={row}
              top={top}
              onHeightChange={(height) => setRowHeight(row.node.id, height)}
              expanded={expanded.has(row.node.id)}
              selected={selectedIds.has(row.node.id)}
              editingField={editingField?.nodeId === row.node.id ? editingField.field : null}
              dropPosition={dropTarget?.rowId === row.node.id ? dropTarget.position : null}
              changeMarker={
                changes?.added.has(row.node.id)
                  ? "added"
                  : changes?.modified.has(row.node.id)
                    ? "modified"
                    : changes?.containsChange.has(row.node.id)
                      ? "contains"
                      : null
              }
              onToggle={handleToggle}
              onSelect={(modifier) => onSelect(row, modifier)}
              onStartEditName={() => onStartEditName(row)}
              onStartEditValue={() => onStartEditValue(row)}
              onCommitEdit={(field, text) => onCommitEdit(row, field, text)}
              onCancelEdit={onCancelEdit}
              onContextMenu={(x, y) => onRowContextMenu(row, x, y)}
              onDecodeBase64={() => onDecodeBase64(row)}
              readOnly={readOnly}
              lineNumber={lineNumbers ? (lineNumbers.lineOf(row) ?? "") : null}
              onDragStart={(event) => {
                event.dataTransfer.setData("text/plain", row.node.name);
                event.dataTransfer.effectAllowed = "move";
                setDragRowId(row.node.id);
                setDragGhost(event);
              }}
              onDragOver={(event) => handleDragOver(row, event)}
              onDrop={(event) => handleDrop(row, event)}
              onDragEnd={() => {
                setDragRowId(null);
                setDropTarget(null);
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

/** Which change-marker dot (if any) a row should show — see CONTEXT.md "Änderungsmarker".
 * `null` when change markers are off (`changes` prop not passed) or this row is unchanged. */
type ChangeMarker = "added" | "modified" | "contains" | null;

interface TreeRowViewProps {
  row: TreeRow;
  top: number;
  onHeightChange: (height: number) => void;
  expanded: boolean;
  selected: boolean;
  editingField: "name" | "value" | null;
  dropPosition: DropPosition | null;
  changeMarker: ChangeMarker;
  onToggle: () => void;
  onSelect: (modifier: SelectModifier) => void;
  onStartEditName: () => void;
  onStartEditValue: () => void;
  onCommitEdit: (field: "name" | "value", newText: string) => void;
  onCancelEdit: () => void;
  onContextMenu: (x: number, y: number) => void;
  onDecodeBase64: () => void;
  readOnly: boolean;
  /** Gutter content: the line number, "" for a node without a file position, `null` = no gutter. */
  lineNumber: number | "" | null;
  onDragStart: (event: React.DragEvent) => void;
  onDragOver: (event: React.DragEvent) => void;
  onDrop: (event: React.DragEvent) => void;
  onDragEnd: () => void;
}

function TreeRowView({
  row,
  top,
  onHeightChange,
  expanded,
  selected,
  editingField,
  dropPosition,
  changeMarker,
  onToggle,
  onSelect,
  onStartEditName,
  onStartEditValue,
  onCommitEdit,
  onCancelEdit,
  onContextMenu,
  onDecodeBase64,
  readOnly,
  lineNumber,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: TreeRowViewProps): React.ReactElement {
  const { t } = useI18n();
  const rowRef = useRef<HTMLDivElement>(null);
  const { node, depth, hasChildren } = row;
  const isCommentRow = node.kind === "comment";
  // Rows sitting INSIDE a commented-out subtree — they carry the same muted styling and the
  // left rail that shows how far the stilllegung reaches (CONTEXT.md, "Auskommentierter Teilbaum").
  const insideComment = isInsideComment(row);
  // Nothing in this row may be edited or dragged: inside a commented-out subtree (the file holds
  // the comment's raw text) or in a view-only document (JSONL).
  const locked = insideComment || readOnly;
  // A JSONL line that is not valid JSON: shown as an error row, the parser's message as tooltip.
  const invalidLine = node.invalidLine;
  // A commented-out subtree shows its markup, not a child count: the count would describe the
  // parsed view, which is not what the file contains.
  const preview = isCommentRow ? (node.value ?? "").trim() : hasChildren ? "" : (node.value ?? "");
  // The child count is its own element right behind the name — never squeezed or wrapped, however
  // long the attributes or values next to it are.
  const childCount = !isCommentRow && hasChildren ? `(${node.children.length})` : "";
  const attributesPreview = node.attributes
    .map((attribute) => `${attribute.name}="${attribute.value}"`)
    .join(" ");
  const dropClass =
    dropPosition === "into"
      ? " tree-row--drop-into"
      : dropPosition === "before"
        ? " tree-row--drop-before"
        : dropPosition === "after"
          ? " tree-row--drop-after"
          : "";

  useLayoutEffect(() => {
    const element = rowRef.current;
    if (!element) return;
    const report = (): void => onHeightChange(element.getBoundingClientRect().height);
    report();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(report);
    observer.observe(element);
    return () => observer.disconnect();
  }, [onHeightChange]);

  // A row click may open a closed node, but closing is explicit on the twisty or via the
  // keyboard/tree-wide actions. Double-click on the empty row area is handled separately below.
  // A Ctrl/Shift click is a pure selection gesture: toggling expand/collapse while picking
  // several rows would reshuffle the very list the user is clicking through.
  function handleRowClick(event: React.MouseEvent): void {
    const modifier = selectModifierOf(event);
    onSelect(modifier);
    if (hasChildren && !expanded && modifier === "none") onToggle();
  }

  return (
    <div
      ref={rowRef}
      className={`tree-row${selected ? " tree-row--selected" : ""}${
        isCommentRow ? " tree-row--comment" : ""
      }${insideComment ? " tree-row--in-comment" : ""}${invalidLine ? " tree-row--invalid" : ""}${dropClass}`}
      title={invalidLine?.message}
      style={{ top, "--depth": depth } as React.CSSProperties}
      onClick={handleRowClick}
      onDoubleClick={(event) => {
        if (event.target !== event.currentTarget || hasChildren || isCommentRow || locked || node.value) return;
        onSelect("none");
        onStartEditValue();
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        // No onSelect here: App decides whether this right-click keeps an existing
        // multi-selection or collapses onto this row (see onRowContextMenu).
        onContextMenu(event.clientX, event.clientY);
      }}
      draggable={row.ancestors.length > 0 && editingField === null && !locked}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
    >
      {lineNumber !== null && (
        <span className="tree-row__line-number" aria-hidden="true">
          {lineNumber}
        </span>
      )}

      <span
        className="tree-row__twisty"
        onClick={(event) => {
          event.stopPropagation();
          onSelect(selectModifierOf(event));
          onToggle();
        }}
      >
        {hasChildren ? (expanded ? "▾" : "▸") : ""}
      </span>

      {changeMarker && (
        <span
          className={`tree-row__change-marker tree-row__change-marker--${changeMarker}`}
          title={t(`tree.changeMarker.${changeMarker}`)}
          aria-hidden="true"
        />
      )}

      {editingField === "name" ? (
        <InlineEditor
          initialValue={node.name}
          onCommit={(text) => onCommitEdit("name", text)}
          onCancel={onCancelEdit}
        />
      ) : isCommentRow ? (
        // The stored name is "#comment" (it exists so paths read like the DOM convention);
        // showing the XML marker instead is what a reader actually recognizes. A double-click
        // edits the comment TEXT — a comment has no name to rename.
        <span
          className="tree-row__comment-marker"
          onDoubleClick={(event) => {
            event.stopPropagation();
            if (locked) return;
            onSelect("none");
            onStartEditValue();
          }}
        >
          &lt;!--
        </span>
      ) : (
        <span
          className="tree-row__name"
          onDoubleClick={(event) => {
            // Inside a commented-out subtree nothing is editable: the file holds the comment's
            // raw text, so an edit here would be silently dropped on save.
            if (locked) return;
            event.stopPropagation();
            onSelect("none"); // editing acts on this one node — collapse any multi-selection
            onStartEditName();
          }}
        >
          {invalidLine ? t("jsonl.invalidLine").replace("{line}", String(invalidLine.line)) : node.name}
        </span>
      )}

      {childCount !== "" && <span className="tree-row__count">{childCount}</span>}

      {node.attributes.length > 0 && (
        <span className="tree-row__attrs" title={attributesPreview}>
          {attributesPreview}
        </span>
      )}

      {editingField === "value" ? (
        <InlineEditor
          initialValue={node.value ?? ""}
          multiline
          onCommit={(text) => onCommitEdit("value", text)}
          onCancel={onCancelEdit}
        />
      ) : (
        preview !== "" && (
          <span
            className="tree-row__preview"
            title={preview}
            onDoubleClick={(event) => {
              if (locked) return; // read-only, see the name handler above
              event.stopPropagation();
              onSelect("none"); // editing acts on this one node — collapse any multi-selection
              onStartEditValue();
            }}
          >
            {preview}
          </span>
        )
      )}

      {!hasChildren && editingField !== "value" && looksLikeBase64(node.value) && (
        <button
          className="tree-row__base64"
          title={t("base64.decode")}
          onClick={(event) => {
            event.stopPropagation();
            onSelect("none"); // decoding acts on this one node — collapse any multi-selection
            onDecodeBase64();
          }}
        >
          base64
        </button>
      )}
    </div>
  );
}

/** A deleted-since-baseline node's placeholder row — purely informational, no click behavior
 * (grill session 2026-07-22 decision: "rein informativ, keine Aktion"; restoring only via the
 * normal undo). See CONTEXT.md "Tombstone". */
function TombstoneRowView({ tombstone, depth, top, height }: { tombstone: Tombstone; depth: number; top: number; height: number }): React.ReactElement {
  const { t } = useI18n();
  const childCount = tombstone.childCount > 0 ? `(${tombstone.childCount})` : "";
  return (
    <div
      className="tree-row tree-row--tombstone"
      style={{ top, height, "--depth": depth } as React.CSSProperties}
      title={t("tree.tombstone.title")}
    >
      <span className="tree-row__twisty" />
      <span className="tree-row__name">{tombstone.name}</span>
      {childCount !== "" && <span className="tree-row__count">{childCount}</span>}
    </div>
  );
}

function InlineEditor({
  initialValue,
  multiline = false,
  onCommit,
  onCancel,
}: {
  initialValue: string;
  multiline?: boolean;
  onCommit: (text: string) => void;
  onCancel: () => void;
}): React.ReactElement {
  const [text, setText] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  useLayoutEffect(() => {
    if (!multiline || !(inputRef.current instanceof HTMLTextAreaElement)) return;

    const textarea = inputRef.current;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.max(18 + 2, Math.min(textarea.scrollHeight, 4 * 18 + 2))}px`;
  }, [multiline, text]);

  return (
    multiline ? (
      <textarea
        ref={(element) => {
          inputRef.current = element;
        }}
        className="tree-row__editor tree-row__editor--multiline"
        rows={1}
        value={text}
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => onCommit(text)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onCommit(text);
          } else if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
          event.stopPropagation();
        }}
      />
    ) : (
      <input
        ref={(element) => {
          inputRef.current = element;
        }}
        className="tree-row__editor"
        value={text}
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => onCommit(text)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onCommit(text);
          } else if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
          event.stopPropagation();
        }}
      />
    )
  );
}
