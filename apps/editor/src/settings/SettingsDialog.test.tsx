import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { page } from "@vitest/browser/context";
import { I18nProvider } from "../i18n/index.js";
import { useSettings } from "../state/settings-store.js";
import { SettingsDialog } from "./SettingsDialog.js";

beforeEach(() => localStorage.setItem("jaxel.locale", "de"));
afterEach(async () => {
  cleanup();
  localStorage.clear();
  await page.viewport(414, 896);
});

function Harness({ onClose }: { onClose: () => void }): React.ReactElement {
  const { settings, setSettings } = useSettings();
  const [open, setOpen] = useState(true);
  return (
    <I18nProvider>
      <button>Öffner</button>
      {open && (
        <SettingsDialog
          settings={settings}
          onChange={setSettings}
          onClose={() => {
            onClose();
            setOpen(false);
          }}
        />
      )}
    </I18nProvider>
  );
}

function renderDialog(onClose = vi.fn()) {
  render(<Harness onClose={onClose} />);
  return onClose;
}

const CATEGORIES = ["Darstellung", "Baum", "Speichern", "Suche", "Dateien & Start"];

describe("SettingsDialog: Kategorien", () => {
  it("zeigt fünf Kategorien und wechselt den Inhalt, ohne dass Optionen verloren gehen", async () => {
    const user = userEvent.setup();
    renderDialog();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(CATEGORIES);
    expect(screen.getByRole("tab", { name: "Darstellung" })).toHaveAttribute("aria-selected", "true");

    const expected: Record<string, Array<[string, string]>> = {
      Darstellung: [["radio", "Hell"], ["radio", "Dunkel"], ["radio", "Nordlicht"], ["radio", "Tanne"],
        ["radio", "Terrakotta"], ["radio", "Kobalt"], ["radio", "Kontrast"], ["radio", "Deutsch"],
        ["radio", "English"], ["slider", "Editor-Schriftgröße"]],
      Baum: [["checkbox", "Geänderte, neue und gelöschte Knoten markieren"],
        ["checkbox", "Zeilennummern im Baum anzeigen"], ["checkbox", "Attribute-Panel anzeigen"]],
      Speichern: [["combobox", "Einrückung"], ["checkbox", "Beim Speichern formatieren (Pretty-Print)"]],
      Suche: [["checkbox", "Filter zeigt Unterbaum der Treffer"],
        ["checkbox", "Namespace-Präfixe in der Trefferliste anzeigen"]],
      "Dateien & Start": [["checkbox", "Automatisch neu laden"], ["checkbox", "Fenster maximiert starten"],
        ["checkbox", "Sitzung wiederherstellen"], ["spinbutton", "Anzahl zuletzt geöffneter Dateien"],
        ["radio", "Als Tabs in einem Fenster"], ["radio", /Als eigene Fenster/ as unknown as string]],
    };
    for (const category of CATEGORIES) {
      await user.click(screen.getByRole("tab", { name: category }));
      expect(screen.getByRole("tab", { name: category })).toHaveAttribute("aria-selected", "true");
      const panel = screen.getByRole("tabpanel");
      for (const [role, name] of expected[category]!) {
        expect(within(panel).getByRole(role, { name }), `${category}: ${String(name)}`).toBeInTheDocument();
      }
    }
  });

  it("bedient die Kategorien mit den Pfeiltasten (Home/Ende, rundherum)", async () => {
    const user = userEvent.setup();
    renderDialog();
    const first = screen.getByRole("tab", { name: "Darstellung" });
    expect(first).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("tab", { name: "Baum" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Baum" })).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "Dateien & Start" })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(first).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(screen.getByRole("tab", { name: "Dateien & Start" })).toHaveFocus();
  });

  it("Änderungen wirken sofort und werden persistiert (Schalter, Schriftgröße, Zurücksetzen)", async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.click(screen.getByRole("tab", { name: "Baum" }));
    await user.click(screen.getByRole("checkbox", { name: "Attribute-Panel anzeigen" }));
    expect(JSON.parse(localStorage.getItem("jaxel.settings")!)).toMatchObject({ showAttributesPanel: false });

    await user.click(screen.getByRole("tab", { name: "Darstellung" }));
    const slider = screen.getByRole("slider", { name: "Editor-Schriftgröße" });
    const reset = screen.getByRole("button", { name: "Zurücksetzen" });
    expect(reset).toBeDisabled();
    fireEvent.change(slider, { target: { value: "14" } });
    expect(JSON.parse(localStorage.getItem("jaxel.settings")!)).toMatchObject({ editorFontSize: 14 });
    expect(screen.getByText("14 px")).toBeInTheDocument();
    await user.click(reset);
    expect(JSON.parse(localStorage.getItem("jaxel.settings")!)).toMatchObject({ editorFontSize: 12 });
  });

  it("Theme-Kacheln zeigen eine Vorschau mit den Farben des jeweiligen Themes", async () => {
    renderDialog();
    const previews = Array.from(document.querySelectorAll<HTMLElement>("[data-theme-preview]"));
    expect(previews).toHaveLength(7);
    const backgrounds = previews.map((el) => getComputedStyle(el).backgroundColor);
    expect(new Set(backgrounds).size).toBeGreaterThanOrEqual(5);
  });
});

describe("SettingsDialog: Bedienung", () => {
  it("Escape schließt und der Fokus kehrt zurück", async () => {
    const user = userEvent.setup();
    const onClose = renderDialog();
    expect(screen.getByRole("dialog", { name: "Einstellungen" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("das Schließen-X und ein Klick auf den Hintergrund schließen, ein Klick in den Dialog nicht", async () => {
    const user = userEvent.setup();
    const onClose = renderDialog();
    await user.click(screen.getByRole("tab", { name: "Suche" }));
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Schließen" }));
    expect(onClose).toHaveBeenCalledOnce();

    cleanup();
    const onClose2 = renderDialog();
    await user.click(document.querySelector(".settings-overlay")!);
    expect(onClose2).toHaveBeenCalledOnce();
  });

  it("Fokus liegt beim Öffnen im Dialog und Tab wandert im Kreis", async () => {
    const user = userEvent.setup();
    renderDialog();
    const dialog = screen.getByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);
    for (let i = 0; i < 12; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    for (let i = 0; i < 12; i++) {
      await user.tab({ shift: true });
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });

  it("gibt den Fokus an das auslösende Element zurück", async () => {
    const user = userEvent.setup();
    function Opener(): React.ReactElement {
      const [open, setOpen] = useState(false);
      const { settings } = useSettings();
      return (
        <I18nProvider>
          <button onClick={() => setOpen(true)}>Öffnen</button>
          {open && <SettingsDialog settings={settings} onChange={() => {}} onClose={() => setOpen(false)} />}
        </I18nProvider>
      );
    }
    render(<Opener />);
    const opener = screen.getByRole("button", { name: "Öffnen" });
    opener.focus();
    await user.click(opener);
    await user.keyboard("{Escape}");
    expect(opener).toHaveFocus();
  });
});

describe("SettingsDialog: passt in kleine Fenster", () => {
  async function checkFits(width: number, height: number, category: string): Promise<HTMLElement> {
    await page.viewport(width, height);
    const user = userEvent.setup();
    renderDialog();
    await user.click(screen.getByRole("tab", { name: category }));
    const dialog = screen.getByRole("dialog");
    const rect = dialog.getBoundingClientRect();
    expect(rect.top).toBeGreaterThanOrEqual(0);
    expect(rect.left).toBeGreaterThanOrEqual(0);
    expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(rect.right).toBeLessThanOrEqual(window.innerWidth);
    const close = screen.getByRole("button", { name: "Schließen" }).getBoundingClientRect();
    expect(close.top).toBeGreaterThanOrEqual(rect.top);
    expect(close.bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(close.right).toBeLessThanOrEqual(window.innerWidth);
    return screen.getByRole("tabpanel");
  }

  it.each(CATEGORIES)("800x500: Dialog liegt im Fenster, X sichtbar (%s)", async (category) => {
    await checkFits(800, 500, category);
  });

  it("640x500: Navigation wird zur horizontalen Tab-Leiste", async () => {
    await checkFits(640, 500, "Dateien & Start");
    const nav = screen.getByRole("tablist");
    expect(getComputedStyle(nav).flexDirection).toBe("row");
    const tops = new Set(screen.getAllByRole("tab").map((tab) => Math.round(tab.getBoundingClientRect().top)));
    expect(tops.size).toBe(1);
  });

  it("breit: Navigation steht links neben dem Inhalt", async () => {
    await checkFits(1280, 800, "Darstellung");
    expect(getComputedStyle(screen.getByRole("tablist")).flexDirection).toBe("column");
  });

  it("Inhalt scrollt, wenn das Fenster zu niedrig ist; Schließen bleibt sichtbar, letzte Option erreichbar", async () => {
    const panel = await checkFits(800, 300, "Dateien & Start");
    expect(getComputedStyle(panel).overflowY).toBe("auto");
    expect(panel.scrollHeight).toBeGreaterThan(panel.clientHeight);
    panel.scrollTop = panel.scrollHeight;
    const lastRow = within(panel).getByRole("radio", { name: /Als eigene Fenster/ }).getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    expect(lastRow.bottom).toBeLessThanOrEqual(panelRect.bottom + 1);
    const close = screen.getByRole("button", { name: "Schließen" }).getBoundingClientRect();
    expect(close.top).toBeGreaterThanOrEqual(0);
  });
});
