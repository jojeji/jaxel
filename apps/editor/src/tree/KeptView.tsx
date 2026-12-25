import React, { Activity, useState } from "react";

interface KeptViewProps {
  /** Whether this view is on screen. */
  active: boolean;
  /** The view's content. Only read while `active` — a hidden view keeps its last content. */
  children: React.ReactNode;
}

/**
 * Keeps a tab's view alive while another tab is on screen: `<Activity>` hides it but preserves
 * its state and DOM, so it comes back as it was left (scroll position, measured row heights).
 *
 * App computes rows, selection etc. for the active tab only, so a hidden view has no current
 * props. It is therefore frozen: it keeps the last element it showed, and because that element
 * stays the same object, React does not re-render the hidden tree at all.
 */
export function KeptView({ active, children }: KeptViewProps): React.ReactElement {
  const [kept, setKept] = useState(children);
  if (active && kept !== children) setKept(children);
  return <Activity mode={active ? "visible" : "hidden"}>{active ? children : kept}</Activity>;
}
