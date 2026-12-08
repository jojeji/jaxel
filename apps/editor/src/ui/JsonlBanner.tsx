import React from "react";
import { useI18n } from "../i18n/index.js";

interface JsonlBannerProps {
  /** Lines of the file that are not valid JSON. */
  invalidCount: number;
  /** Selects and scrolls to the first of them; absent where that is not possible (focus tab). */
  onJumpToFirst?: () => void;
}

/**
 * The strip above a JSONL document's view: says it is view-only, and — when some lines are not
 * valid JSON — how many, with a jump to the first. Styled like the other persistent hint strips
 * (focus breadcrumb, change hint); the error part uses the theme's `--danger` colours.
 */
export function JsonlBanner({ invalidCount, onJumpToFirst }: JsonlBannerProps): React.ReactElement {
  const { t } = useI18n();
  return (
    <div className="jsonl-banner" role="status">
      <span className="jsonl-banner__readonly">{t("jsonl.readOnly")}</span>
      {invalidCount > 0 && (
        <>
          <span className="jsonl-banner__invalid">
            {t(invalidCount === 1 ? "jsonl.invalidOne" : "jsonl.invalidMany").replace("{n}", String(invalidCount))}
          </span>
          {onJumpToFirst && (
            <button type="button" className="jsonl-banner__jump" onClick={onJumpToFirst}>
              {t("jsonl.jumpToFirst")}
            </button>
          )}
        </>
      )}
    </div>
  );
}
