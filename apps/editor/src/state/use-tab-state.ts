import { useCallback, useState } from "react";

type Update<T> = T | ((previous: T) => T);

/**
 * A `useState` with one value per tab, keyed by the tab's stable id. Reading is derived from the
 * active tab, so the very first render after a tab switch already has the right value — nothing is
 * copied back and forth in an effect. The setter writes to the tab it was rendered for.
 *
 * `initial` must be a constant (it is what a tab without a stored value shows).
 */
export function useTabState<T>(
  tabId: string | null,
  initial: T,
): [T, (update: Update<T>) => void, (closedIds: string[]) => void] {
  const [byTab, setByTab] = useState<ReadonlyMap<string, T>>(() => new Map());
  const value = tabId !== null && byTab.has(tabId) ? byTab.get(tabId)! : initial;

  const setValue = useCallback(
    (update: Update<T>): void => {
      if (tabId === null) return;
      setByTab((current) => {
        const previous = current.has(tabId) ? current.get(tabId)! : initial;
        const next = typeof update === "function" ? (update as (previous: T) => T)(previous) : update;
        return Object.is(next, previous) ? current : new Map(current).set(tabId, next);
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `initial` is a constant, see above
    [tabId],
  );

  const forget = useCallback((closedIds: string[]): void => {
    setByTab((current) => {
      const next = new Map(current);
      for (const id of closedIds) next.delete(id);
      return next;
    });
  }, []);

  return [value, setValue, forget];
}
