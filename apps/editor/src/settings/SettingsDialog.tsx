import React from "react";
import { useI18n, type Locale } from "../i18n/index.js";
import type { Settings, Theme, WindowMode } from "../state/settings-store.js";
import { INDENT_MAX, INDENT_MIN, normalizeIndent } from "../state/settings-store.js";
import { RECENT_FILES_LIMIT_MAX } from "../state/local-prefs.js";

interface SettingsDialogProps {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onClose: () => void;
}

const INDENT_WIDTHS = Array.from({ length: INDENT_MAX - INDENT_MIN + 1 }, (_, i) => INDENT_MIN + i);

const THEMES: Theme[] = ["light", "dark", "nordlicht", "tanne", "terrakotta", "kobalt", "kontrast"];

export function SettingsDialog({ settings, onChange, onClose }: SettingsDialogProps): React.ReactElement {
  const { locale, setLocale, t } = useI18n();

  return (
    <div className="settings-overlay" onClick={onClose}>
      <div className="settings-dialog" onClick={(event) => event.stopPropagation()}>
        <h2>{t("settings.title")}</h2>

        <fieldset className="settings-dialog__theme-grid">
          <legend>{t("settings.theme")}</legend>
          {THEMES.map((theme) => (
            <label key={theme}>
              <input
                type="radio"
                name="theme"
                checked={settings.theme === theme}
                onChange={() => onChange({ theme })}
              />
              {t(`settings.theme.${theme}`)}
            </label>
          ))}
        </fieldset>

        <fieldset>
          <legend>{t("settings.language")}</legend>
          <label>
            <input type="radio" name="locale" checked={locale === "de"} onChange={() => setLocale("de" as Locale)} />
            Deutsch
          </label>
          <label>
            <input type="radio" name="locale" checked={locale === "en"} onChange={() => setLocale("en" as Locale)} />
            English
          </label>
        </fieldset>

        <fieldset>
          <legend>{t("settings.search")}</legend>
          <label>
            <input
              type="checkbox"
              checked={settings.filterIncludesSubtree}
              onChange={(event) => onChange({ filterIncludesSubtree: event.target.checked })}
            />
            {t("settings.filterSubtree")}
          </label>
          <label>
            <input
              type="checkbox"
              checked={settings.searchShowNamespaces}
              onChange={(event) => onChange({ searchShowNamespaces: event.target.checked })}
            />
            {t("settings.searchShowNamespaces")}
          </label>
        </fieldset>

        <fieldset>
          <legend>{t("settings.externalChanges")}</legend>
          <label>
            <input
              type="checkbox"
              checked={settings.autoReloadOnExternalChange}
              onChange={(event) => onChange({ autoReloadOnExternalChange: event.target.checked })}
            />
            {t("settings.autoReload")}
          </label>
        </fieldset>

        <fieldset>
          <legend>{t("settings.saving")}</legend>
          <label>
            <span>{t("settings.indent")}</span>
            <select
              aria-label={t("settings.indent")}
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
          </label>
          <small className="settings-dialog__hint">{t("settings.indentHint")}</small>
          <label>
            <input
              type="checkbox"
              checked={settings.prettyPrintOnSave}
              onChange={(event) => onChange({ prettyPrintOnSave: event.target.checked })}
            />
            {t("settings.prettyPrint")}
          </label>
          <small className="settings-dialog__hint">{t("settings.prettyPrintHint")}</small>
        </fieldset>

        <fieldset>
          <legend>{t("settings.tree")}</legend>
          <label className="settings-dialog__range-label">
            <span>{t("settings.editorFontSize")}: {settings.editorFontSize}px</span>
            <input type="range" min="10" max="20" step="1" value={settings.editorFontSize}
              onChange={(event) => onChange({ editorFontSize: Number(event.target.value) })} />
          </label>
          <button type="button" onClick={() => onChange({ editorFontSize: 12 })}>{t("settings.editorFontSizeReset")}</button>
          <label>
            <input
              type="checkbox"
              checked={settings.showTreeChangeMarkers}
              onChange={(event) => onChange({ showTreeChangeMarkers: event.target.checked })}
            />
            {t("settings.showTreeChangeMarkers")}
          </label>
          <label>
            <input
              type="checkbox"
              checked={settings.showTreeLineNumbers}
              onChange={(event) => onChange({ showTreeLineNumbers: event.target.checked })}
            />
            {t("settings.showTreeLineNumbers")}
          </label>
          <label>
            <input type="checkbox" checked={settings.showAttributesPanel}
              onChange={(event) => onChange({ showAttributesPanel: event.target.checked })} />
            {t("settings.showAttributesPanel")}
          </label>
        </fieldset>

        <fieldset>
          <legend>{t("settings.startup")}</legend>
          <label>
            <input
              type="checkbox"
              checked={settings.startMaximized}
              onChange={(event) => onChange({ startMaximized: event.target.checked })}
            />
            {t("settings.startMaximized")}
          </label>
          <label>
            <input
              type="checkbox"
              checked={settings.restoreSession}
              onChange={(event) => onChange({ restoreSession: event.target.checked })}
            />
            {t("settings.restoreSession")}
          </label>
          <label className="settings-dialog__range-label">
            <span>{t("settings.recentFilesLimit")}</span>
            <input
              type="number"
              min="0"
              max={RECENT_FILES_LIMIT_MAX}
              step="1"
              value={settings.recentFilesLimit}
              onChange={(event) => onChange({ recentFilesLimit: Number(event.target.value) })}
            />
          </label>
        </fieldset>

        <fieldset>
          <legend>{t("settings.windowMode")}</legend>
          <label>
            <input
              type="radio"
              name="windowMode"
              checked={settings.windowMode === "tabs"}
              onChange={() => onChange({ windowMode: "tabs" as WindowMode })}
            />
            {t("settings.windowMode.tabs")}
          </label>
          <label className="settings-dialog__disabled-option" title={t("settings.windowMode.comingSoon")}>
            <input type="radio" name="windowMode" checked={false} disabled />
            {t("settings.windowMode.windows")} ({t("settings.windowMode.comingSoon")})
          </label>
        </fieldset>

        <button className="primary" onClick={onClose}>
          {t("settings.close")}
        </button>
      </div>
    </div>
  );
}
