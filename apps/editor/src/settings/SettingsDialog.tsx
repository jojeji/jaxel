import React, { useEffect, useId, useRef, useState } from "react";
import { FloppyDisk, FolderOpen, MagnifyingGlass, Palette, TreeStructure, X, type Icon } from "@phosphor-icons/react";
import { useI18n, type Locale } from "../i18n/index.js";
import type { Settings, Theme, WindowMode } from "../state/settings-store.js";
import {
  EDITOR_FONT_SIZE_DEFAULT,
  EDITOR_FONT_SIZE_MAX,
  EDITOR_FONT_SIZE_MIN,
  INDENT_MAX,
  INDENT_MIN,
  normalizeIndent,
} from "../state/settings-store.js";
import { RECENT_FILES_LIMIT_MAX } from "../state/local-prefs.js";

interface SettingsDialogProps {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onClose: () => void;
}

const INDENT_WIDTHS = Array.from({ length: INDENT_MAX - INDENT_MIN + 1 }, (_, i) => INDENT_MIN + i);

const THEMES: Theme[] = ["light", "dark", "nordlicht", "tanne", "terrakotta", "kobalt", "kontrast"];

type CategoryId = "appearance" | "tree" | "saving" | "search" | "files";

const CATEGORIES: { id: CategoryId; labelKey: string; icon: Icon }[] = [
  { id: "appearance", labelKey: "settings.cat.appearance", icon: Palette },
  { id: "tree", labelKey: "settings.tree", icon: TreeStructure },
  { id: "saving", labelKey: "settings.saving", icon: FloppyDisk },
  { id: "search", labelKey: "settings.search", icon: MagnifyingGlass },
  { id: "files", labelKey: "settings.cat.files", icon: FolderOpen },
];

const FOCUSABLE =
  'button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** Eine Einstellung als Zeile: Titel + gedämpfte Beschreibung links, Steuerelement rechts. Das
 * umschließende <label> macht die ganze Zeile klickbar; der zugängliche Name ist nur der Titel. */
function Row({
  title,
  hint,
  children,
  group,
}: {
  title: string;
  hint?: string;
  children: (ids: { labelId: string; hintId: string | undefined }) => React.ReactNode;
  /** Steuerelement bringt eigene <label>s mit (Radiogruppen): Zeile ist dann ein <div>. */
  group?: boolean;
}): React.ReactElement {
  const id = useId();
  const labelId = `${id}-l`;
  const hintId = hint ? `${id}-h` : undefined;
  const Tag = group ? "div" : "label";
  return (
    <Tag className="sd-row">
      <span className="sd-row__text">
        <span className="sd-row__title" id={labelId}>{title}</span>
        {hint && <small className="sd-row__hint" id={hintId}>{hint}</small>}
      </span>
      <span className="sd-row__control">{children({ labelId, hintId })}</span>
    </Tag>
  );
}

function Switch({
  checked,
  onChange,
  labelId,
  hintId,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  labelId: string;
  hintId: string | undefined;
}): React.ReactElement {
  return (
    <input
      className="sd-switch"
      type="checkbox"
      checked={checked}
      aria-labelledby={labelId}
      aria-describedby={hintId}
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}

/** Zeile mit Schalter. */
function SwitchRow({
  title,
  hint,
  checked,
  onChange,
}: {
  title: string;
  hint?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}): React.ReactElement {
  return (
    <Row title={title} hint={hint}>
      {(ids) => <Switch checked={checked} onChange={onChange} {...ids} />}
    </Row>
  );
}

export function SettingsDialog({ settings, onChange, onClose }: SettingsDialogProps): React.ReactElement {
  const { locale, setLocale, t } = useI18n();
  const [category, setCategoryState] = useState<CategoryId>("appearance");
  const dialogRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const titleId = useId();
  const previouslyFocusedRef = useRef<HTMLElement | null>(
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );

  const setCategory = setCategoryState;

  // Fokus beim Öffnen in den Dialog (aktive Kategorie), beim Schließen zurück.
  useEffect(() => {
    tabRefs.current[category]?.focus();
    const previouslyFocused = previouslyFocusedRef.current;
    return () => {
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
    // Nur beim Öffnen/Schließen — der Kategoriewechsel behält den Fokus selbst.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>): void {
    const keys = ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const index = CATEGORIES.findIndex((c) => c.id === category);
    let next = index;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = CATEGORIES.length - 1;
    else if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (index + 1) % CATEGORIES.length;
    else next = (index - 1 + CATEGORIES.length) % CATEGORIES.length;
    const target = CATEGORIES[next]!;
    setCategory(target.id);
    tabRefs.current[target.id]?.focus();
  }

  const panelId = `${titleId}-panel`;

  return (
    <div className="settings-overlay" onClick={onClose} onKeyDown={handleKeyDown}>
      <div
        ref={dialogRef}
        className="sd"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="sd__header">
          <h2 id={titleId}>{t("settings.title")}</h2>
          <button type="button" className="sd__close" aria-label={t("settings.close")} title={t("settings.close")} onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="sd__body">
          <div className="sd__nav" role="tablist" aria-orientation="vertical" aria-label={t("settings.nav")}>
            {CATEGORIES.map(({ id, labelKey, icon: CategoryIcon }) => (
              <button
                key={id}
                ref={(el) => {
                  tabRefs.current[id] = el;
                }}
                type="button"
                role="tab"
                id={`${titleId}-tab-${id}`}
                aria-selected={category === id}
                aria-controls={panelId}
                tabIndex={category === id ? 0 : -1}
                className="sd__tab"
                onClick={() => setCategory(id)}
                onKeyDown={handleTabKeyDown}
              >
                <CategoryIcon size={18} aria-hidden="true" />
                <span>{t(labelKey)}</span>
              </button>
            ))}
          </div>

          <div
            className="sd__content"
            role="tabpanel"
            id={panelId}
            aria-labelledby={`${titleId}-tab-${category}`}
          >
            {category === "appearance" && (
              <>
                <section className="sd-section">
                  <h3>{t("settings.theme")}</h3>
                  <div className="sd-themes" role="radiogroup" aria-label={t("settings.theme")}>
                    {THEMES.map((theme) => (
                      <label key={theme} className="sd-theme">
                        <input
                          type="radio"
                          name="theme"
                          checked={settings.theme === theme}
                          onChange={() => onChange({ theme })}
                        />
                        <span className="sd-theme__preview" data-theme-preview={theme} aria-hidden="true">
                          <span className="sd-theme__bar" />
                          <span className="sd-theme__lines">
                            <i />
                            <i />
                            <i />
                          </span>
                          <span className="sd-theme__dot" />
                        </span>
                        <span className="sd-theme__name">{t(`settings.theme.${theme}`)}</span>
                      </label>
                    ))}
                  </div>
                </section>
                <section className="sd-section">
                  <Row group title={t("settings.language")} hint={t("settings.language.hint")}>
                    {() => (
                      <span className="sd-segmented" role="radiogroup" aria-label={t("settings.language")}>
                        <label>
                          <input type="radio" name="locale" checked={locale === "de"} onChange={() => setLocale("de" as Locale)} />
                          <span>Deutsch</span>
                        </label>
                        <label>
                          <input type="radio" name="locale" checked={locale === "en"} onChange={() => setLocale("en" as Locale)} />
                          <span>English</span>
                        </label>
                      </span>
                    )}
                  </Row>
                  <Row title={t("settings.editorFontSize")} hint={t("settings.editorFontSize.hint")}>
                    {({ labelId, hintId }) => (
                      <span className="sd-slider">
                        <input
                          type="range"
                          min={EDITOR_FONT_SIZE_MIN}
                          max={EDITOR_FONT_SIZE_MAX}
                          step="1"
                          value={settings.editorFontSize}
                          aria-labelledby={labelId}
                          aria-describedby={hintId}
                          aria-valuetext={`${settings.editorFontSize} px`}
                          onChange={(event) => onChange({ editorFontSize: Number(event.target.value) })}
                        />
                        <output className="sd-slider__value">{settings.editorFontSize} px</output>
                        <button
                          type="button"
                          className="sd-link"
                          disabled={settings.editorFontSize === EDITOR_FONT_SIZE_DEFAULT}
                          onClick={(event) => {
                            event.preventDefault();
                            onChange({ editorFontSize: EDITOR_FONT_SIZE_DEFAULT });
                          }}
                        >
                          {t("settings.editorFontSizeReset")}
                        </button>
                      </span>
                    )}
                  </Row>
                </section>
              </>
            )}

            {category === "tree" && (
              <section className="sd-section">
                <SwitchRow
                  title={t("settings.showTreeChangeMarkers")}
                  hint={t("settings.showTreeChangeMarkers.hint")}
                  checked={settings.showTreeChangeMarkers}
                  onChange={(showTreeChangeMarkers) => onChange({ showTreeChangeMarkers })}
                />
                <SwitchRow
                  title={t("settings.showTreeLineNumbers")}
                  hint={t("settings.showTreeLineNumbers.hint")}
                  checked={settings.showTreeLineNumbers}
                  onChange={(showTreeLineNumbers) => onChange({ showTreeLineNumbers })}
                />
                <SwitchRow
                  title={t("settings.showAttributesPanel")}
                  hint={t("settings.showAttributesPanel.hint")}
                  checked={settings.showAttributesPanel}
                  onChange={(showAttributesPanel) => onChange({ showAttributesPanel })}
                />
              </section>
            )}

            {category === "saving" && (
              <section className="sd-section">
                <Row title={t("settings.indent")} hint={t("settings.indent.hint")}>
                  {({ labelId, hintId }) => (
                    <select
                      className="sd-select"
                      aria-labelledby={labelId}
                      aria-describedby={hintId}
                      value={String(settings.indent)}
                      onChange={(event) =>
                        onChange({ indent: normalizeIndent(event.target.value === "tab" ? "tab" : Number(event.target.value)) })
                      }
                    >
                      {INDENT_WIDTHS.map((width) => (
                        <option key={width} value={String(width)}>
                          {width} {t(width === 1 ? "settings.indent.space" : "settings.indent.spaces")}
                        </option>
                      ))}
                      <option value="tab">{t("settings.indent.tab")}</option>
                    </select>
                  )}
                </Row>
                <SwitchRow
                  title={t("settings.prettyPrint")}
                  hint={t("settings.prettyPrintHint")}
                  checked={settings.prettyPrintOnSave}
                  onChange={(prettyPrintOnSave) => onChange({ prettyPrintOnSave })}
                />
              </section>
            )}

            {category === "search" && (
              <section className="sd-section">
                <SwitchRow
                  title={t("settings.filterSubtree")}
                  hint={t("settings.filterSubtree.hint")}
                  checked={settings.filterIncludesSubtree}
                  onChange={(filterIncludesSubtree) => onChange({ filterIncludesSubtree })}
                />
                <SwitchRow
                  title={t("settings.searchShowNamespaces")}
                  hint={t("settings.searchShowNamespaces.hint")}
                  checked={settings.searchShowNamespaces}
                  onChange={(searchShowNamespaces) => onChange({ searchShowNamespaces })}
                />
              </section>
            )}

            {category === "files" && (
              <section className="sd-section">
                <SwitchRow
                  title={t("settings.autoReload")}
                  hint={t("settings.autoReload.hint")}
                  checked={settings.autoReloadOnExternalChange}
                  onChange={(autoReloadOnExternalChange) => onChange({ autoReloadOnExternalChange })}
                />
                <SwitchRow
                  title={t("settings.startMaximized")}
                  hint={t("settings.startMaximized.hint")}
                  checked={settings.startMaximized}
                  onChange={(startMaximized) => onChange({ startMaximized })}
                />
                <SwitchRow
                  title={t("settings.restoreSession")}
                  hint={t("settings.restoreSession.hint")}
                  checked={settings.restoreSession}
                  onChange={(restoreSession) => onChange({ restoreSession })}
                />
                <Row title={t("settings.recentFilesLimit")} hint={t("settings.recentFilesLimit.hint")}>
                  {({ labelId, hintId }) => (
                    <input
                      className="sd-number"
                      type="number"
                      min="0"
                      max={RECENT_FILES_LIMIT_MAX}
                      step="1"
                      value={settings.recentFilesLimit}
                      aria-labelledby={labelId}
                      aria-describedby={hintId}
                      onChange={(event) => onChange({ recentFilesLimit: Number(event.target.value) })}
                    />
                  )}
                </Row>
                <Row group title={t("settings.windowMode")}>
                  {() => (
                    <span className="sd-choices" role="radiogroup" aria-label={t("settings.windowMode")}>
                      <label>
                        <input
                          type="radio"
                          name="windowMode"
                          checked={settings.windowMode === "tabs"}
                          onChange={() => onChange({ windowMode: "tabs" as WindowMode })}
                        />
                        {t("settings.windowMode.tabs")}
                      </label>
                      <label className="sd-choices__disabled" title={t("settings.windowMode.comingSoon")}>
                        <input type="radio" name="windowMode" checked={false} disabled />
                        {t("settings.windowMode.windows")} ({t("settings.windowMode.comingSoon")})
                      </label>
                    </span>
                  )}
                </Row>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
