import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { createNode, type TreeLineLookup } from "@jaxel/core";
import { I18nProvider } from "../i18n/index.js";
import { TreeView } from "./TreeView.js";
import type { TreeRow } from "./flatten.js";

afterEach(cleanup);

describe("TreeView scroll layout", () => {
  it("leaves one row of scroll space below the final XML element", () => {
    const node = createNode({
      name: "a-very-wide-element-name-that-forces-horizontal-scrolling",
      value: "content",
    });
    const rows: TreeRow[] = [{ node, ancestors: [], depth: 0, hasChildren: false }];
    const noop = vi.fn();

    const { container } = render(
      <I18nProvider>
        <div style={{ display: "flex", width: 180, height: 66 }}>
          <TreeView
            rows={rows}
            expanded={new Set()}
            selectedIds={new Set()}
            onToggle={noop}
            onSelect={noop}
            editingField={null}
            onStartEditName={noop}
            onStartEditValue={noop}
            onCommitEdit={noop}
            onCancelEdit={noop}
            onRowContextMenu={noop}
            onMoveNode={noop}
            onDecodeBase64={noop}
          />
        </div>
      </I18nProvider>,
    );

    const spacer = container.querySelector<HTMLElement>(".tree-view__spacer");
    const finalRow = container.querySelector<HTMLElement>(".tree-row");
    expect(spacer).not.toBeNull();
    expect(finalRow).not.toBeNull();
    expect(spacer!.getBoundingClientRect().bottom - finalRow!.getBoundingClientRect().bottom).toBe(
      finalRow!.getBoundingClientRect().height,
    );
  });
});

const noop = vi.fn();

function renderTree(rows: TreeRow[], props: Partial<React.ComponentProps<typeof TreeView>> = {}, width = 360) {
  return render(
    <I18nProvider>
      <div style={{ display: "flex", width, height: 300 }}>
        <TreeView
          rows={rows}
          expanded={new Set()}
          selectedIds={new Set()}
          onToggle={noop}
          onSelect={noop}
          editingField={null}
          onStartEditName={noop}
          onStartEditValue={noop}
          onCommitEdit={noop}
          onCancelEdit={noop}
          onRowContextMenu={noop}
          onMoveNode={noop}
          onDecodeBase64={noop}
          {...props}
        />
      </div>
    </I18nProvider>,
  );
}

function chPx(row: HTMLElement): number {
  const probe = document.createElement("span");
  probe.style.cssText = "display:inline-block;width:1ch;position:absolute;visibility:hidden";
  row.appendChild(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width;
}

describe("Kindanzahl", () => {
  const xmlns = (name: string) => ({ name, value: `urn:un:unece:uncefact:data:standard:${name}:100` });
  function invoiceRows(): TreeRow[] {
    const children = [createNode({ name: "a" }), createNode({ name: "b" }), createNode({ name: "c" })];
    const root = createNode({
      name: "rsm:CrossIndustryInvoice",
      attributes: [
        xmlns("xmlns:rsm"),
        xmlns("xmlns:qdt"),
        xmlns("xmlns:ram"),
        xmlns("xmlns:udt"),
      ],
      children,
    });
    return [{ node: root, ancestors: [], depth: 0, hasChildren: true }];
  }

  it("bleibt bei langen, umbrechenden Attributen einzeilig und ungequetscht (Marcel, 0.13.0)", () => {
    for (const width of [260, 360, 520]) {
      const { container, unmount } = renderTree(invoiceRows(), {}, width);
      const count = container.querySelector<HTMLElement>(".tree-row__count")!;
      expect(count.textContent).toBe("(3)");
      // Die Attribute brechen tatsaechlich um (sonst wuerde der Test nichts beweisen) ...
      const attrs = container.querySelector<HTMLElement>(".tree-row__attrs")!;
      expect(attrs.getBoundingClientRect().height).toBeGreaterThan(40);
      // ... der Zaehler aber nicht: eine Zeile, volle Textbreite.
      expect(count.getClientRects()).toHaveLength(1);
      expect(count.getBoundingClientRect().height).toBeLessThan(20);
      const natural = document.createElement("span");
      natural.textContent = "(3)";
      natural.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap";
      count.parentElement!.appendChild(natural);
      expect(count.getBoundingClientRect().width).toBeGreaterThanOrEqual(natural.getBoundingClientRect().width - 0.5);
      natural.remove();
      unmount();
    }
  });

  it("steht direkt hinter dem Namen, vor den Attributen", () => {
    const { container } = renderTree(invoiceRows());
    const name = container.querySelector<HTMLElement>(".tree-row__name")!;
    expect(name.nextElementSibling).toBe(container.querySelector(".tree-row__count"));
    expect(name.nextElementSibling!.nextElementSibling).toBe(container.querySelector(".tree-row__attrs"));
  });

  it("Blattwerte bleiben Vorschau-Text, ohne Zaehler", () => {
    const leaf = createNode({ name: "ID", value: "INV-1" });
    const { container } = renderTree([{ node: leaf, ancestors: [], depth: 0, hasChildren: false }]);
    expect(container.querySelector(".tree-row__count")).toBeNull();
    expect(container.querySelector(".tree-row__preview")!.textContent).toBe("INV-1");
  });
});

describe("Baum-Einzug", () => {
  function nestedRows(): TreeRow[] {
    const nodes = [createNode({ name: "a" }), createNode({ name: "b" }), createNode({ name: "c", value: "x" })];
    return nodes.map((node, depth) => ({
      node,
      ancestors: nodes.slice(0, depth),
      depth,
      hasChildren: false,
    }));
  }
  const paddings = (container: HTMLElement): number[] =>
    Array.from(container.querySelectorAll<HTMLElement>(".tree-row")).map((row) => parseFloat(getComputedStyle(row).paddingLeft));

  it("eine Ebene = eingestellte Zeichenzahl in Schriftbreiten (2 und 5)", () => {
    for (const chars of [2, 5]) {
      const { container, unmount } = renderTree(nestedRows(), { indentChars: chars });
      const ch = chPx(container.querySelector<HTMLElement>(".tree-row")!);
      const [p0, p1, p2] = paddings(container);
      expect(p0).toBe(0);
      expect(p1).toBeCloseTo(chars * ch, 0);
      expect(p2).toBeCloseTo(2 * chars * ch, 0);
      unmount();
    }
  });

  it("skaliert mit der Editor-Schriftgroesse", () => {
    const { container } = renderTree(nestedRows(), { indentChars: 4 });
    const tree = container.querySelector<HTMLElement>(".tree-view")!;
    const before = paddings(container)[1]!;
    tree.style.setProperty("--editor-font-size", "20px");
    expect(paddings(container)[1]!).toBeGreaterThan(before * 1.5);
  });

  it("Twisty behaelt seine feste Breite, auch bei 1 Zeichen je Ebene", () => {
    const { container } = renderTree(nestedRows(), { indentChars: 1 });
    for (const twisty of Array.from(container.querySelectorAll<HTMLElement>(".tree-row__twisty"))) {
      expect(twisty.getBoundingClientRect().width).toBe(14);
    }
  });

  it("Drop-Indikator beginnt am Einzug der Zeile", () => {
    const rows = nestedRows();
    const { container } = renderTree(rows, { indentChars: 5 });
    const row = container.querySelectorAll<HTMLElement>(".tree-row")[2]!;
    row.classList.add("tree-row--drop-before");
    const indicatorLeft = parseFloat(getComputedStyle(row, "::before").left);
    expect(indicatorLeft).toBeCloseTo(parseFloat(getComputedStyle(row).paddingLeft), 0);
  });
});

describe("Zeilennummern", () => {
  const lookup: TreeLineLookup = {
    lineCount: 1234,
    lineOf: ({ node }) => (node.name === "b" ? null : node.name === "a" ? 7 : 1234),
  };
  function rows(): TreeRow[] {
    return ["a", "b", "c"].map((name) => ({ node: createNode({ name }), ancestors: [], depth: 0, hasChildren: false }));
  }

  it("ohne Lookup keine Spalte, mit Lookup eine je Zeile (leer ohne Position)", () => {
    const off = renderTree(rows());
    expect(off.container.querySelector(".tree-row__line-number")).toBeNull();
    const base = parseFloat(getComputedStyle(off.container.querySelector<HTMLElement>(".tree-row")!).paddingLeft);
    off.unmount();

    const { container } = renderTree(rows(), { lineNumbers: lookup });
    const numbers = Array.from(container.querySelectorAll<HTMLElement>(".tree-row__line-number"));
    expect(numbers.map((n) => n.textContent)).toEqual(["7", "", "1234"]);
    // rechtsbuendig, Breite = 4 Ziffern + Rand, Zeile ruecken um die Spalte ein
    const row = container.querySelector<HTMLElement>(".tree-row")!;
    expect(getComputedStyle(numbers[0]!).textAlign).toBe("right");
    expect(numbers[0]!.getBoundingClientRect().width).toBeCloseTo(4 * chPx(row) + 14, 0);
    expect(parseFloat(getComputedStyle(row).paddingLeft)).toBeCloseTo(base + 4 * chPx(row) + 14, 0);
  });

  it("Spaltenbreite folgt der Ziffernzahl", () => {
    const narrow: TreeLineLookup = { lineCount: 9, lineOf: () => 1 };
    const { container } = renderTree(rows(), { lineNumbers: narrow });
    const number = container.querySelector<HTMLElement>(".tree-row__line-number")!;
    expect(number.getBoundingClientRect().width).toBeCloseTo(chPx(container.querySelector<HTMLElement>(".tree-row")!) + 14, 0);
  });
});
