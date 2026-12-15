import { useCallback, useState } from "react";

const EMPTY: ReadonlySet<number> = new Set();

type SelectionState = { key: unknown; ids: ReadonlySet<number> };

/**
 * Tracks selected row ids. When `resetKey` changes (for example the list's
 * page, filters or sort) the selection is discarded, so bulk actions can never
 * touch rows the user can no longer see.
 */
export function useSelection(resetKey?: unknown) {
  const [state, setState] = useState<SelectionState>({ key: resetKey, ids: EMPTY });
  const selected = Object.is(state.key, resetKey) ? state.ids : EMPTY;

  const update = useCallback(
    (change: (current: ReadonlySet<number>) => ReadonlySet<number>) => {
      setState((current) => {
        const base = Object.is(current.key, resetKey) ? current.ids : EMPTY;
        return { key: resetKey, ids: change(base) };
      });
    },
    [resetKey],
  );

  const toggle = useCallback(
    (id: number) => {
      update((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    },
    [update],
  );

  const selectAll = useCallback((ids: number[]) => update(() => new Set(ids)), [update]);
  const clear = useCallback(
    () => update((current) => (current.size === 0 ? current : EMPTY)),
    [update],
  );

  return { selected, toggle, selectAll, clear };
}
