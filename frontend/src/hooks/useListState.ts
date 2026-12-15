import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { ListParams } from "../types/paging";

export type FilterValue = string | number | boolean | undefined;
export type SortDirection = "asc" | "desc";

const coreParams = new Set(["page", "pageSize", "search", "sortBy", "sortDir"]);

export type ListStateDefaults<F extends Record<string, FilterValue>> = {
  page?: number;
  pageSize: number;
  search?: string;
  sortBy: string;
  sortDir: SortDirection;
  filters?: Partial<F>;
};

export type ListStatePatch<F extends Record<string, FilterValue>> = {
  pageSize?: number;
  search?: string;
  sortBy?: string;
  sortDir?: SortDirection;
  filters?: Partial<F>;
};

export type ListState<F extends Record<string, FilterValue>> = {
  page: number;
  pageSize: number;
  search: string;
  sortBy: string;
  sortDir: SortDirection;
  filters: F;
  setPage: (page: number) => void;
  applyFilters: (next?: ListStatePatch<F>) => void;
  clearFilters: (overrides?: ListStatePatch<F>) => void;
  listParams: ListParams & Partial<F>;
};

function positiveInt(value: string | number | null | undefined, fallback: number): number {
  if (value === null || value === undefined || value === "") return fallback;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function parseFilterValue(raw: string | null, fallback: FilterValue): FilterValue {
  if (raw === null || raw === "") return fallback;
  if (typeof fallback === "number") {
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  if (typeof fallback === "boolean") {
    if (raw === "true") return true;
    if (raw === "false") return false;
    return fallback;
  }
  if (raw === "true") return true;
  if (raw === "false") return false;
  const numeric = Number(raw);
  return raw.trim() !== "" && Number.isFinite(numeric) ? numeric : raw;
}

function writeParam(params: URLSearchParams, key: string, value: FilterValue) {
  if (value === undefined || value === "") params.delete(key);
  else params.set(key, String(value));
}

export default function useListState<F extends Record<string, FilterValue>>(
  defaults: ListStateDefaults<F>,
): ListState<F> {
  const [searchParams, setSearchParams] = useSearchParams();
  const [knownFilterKeys, setKnownFilterKeys] = useState<string[]>(() =>
    Object.keys(defaults.filters ?? {}),
  );
  const defaultPage = positiveInt(defaults.page, 1);
  const defaultPageSize = positiveInt(defaults.pageSize, 20);
  const defaultSearch = defaults.search ?? "";
  const defaultFilters = useMemo(() => defaults.filters ?? ({} as Partial<F>), [defaults.filters]);
  const defaultFilterValues = defaultFilters as Record<string, FilterValue>;

  const update = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          mutate(next);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const page = positiveInt(searchParams.get("page"), defaultPage);
  const pageSize = positiveInt(searchParams.get("pageSize"), defaultPageSize);
  const search = searchParams.get("search") ?? defaultSearch;
  const sortBy = searchParams.get("sortBy") ?? defaults.sortBy;
  const rawSortDir = searchParams.get("sortDir");
  const sortDir: SortDirection =
    rawSortDir === "asc" || rawSortDir === "desc" ? rawSortDir : defaults.sortDir;

  const filters = useMemo(() => {
    const result: Record<string, FilterValue> = {};
    for (const key of knownFilterKeys) {
      if (coreParams.has(key)) continue;
      result[key] = parseFilterValue(searchParams.get(key), defaultFilterValues[key]);
    }
    return result as F;
  }, [knownFilterKeys, searchParams, defaultFilterValues]);

  const setPage = useCallback(
    (next: number) => {
      update((params) => params.set("page", String(positiveInt(next, defaultPage))));
    },
    [defaultPage, update],
  );

  const applyFilters = useCallback(
    (next: ListStatePatch<F> = {}) => {
      const patchFilters = (next.filters ?? {}) as Record<string, FilterValue>;
      const patchKeys = Object.keys(patchFilters);
      setKnownFilterKeys((current) => {
        const missing = patchKeys.filter((key) => !current.includes(key));
        return missing.length > 0 ? [...current, ...missing] : current;
      });
      // Acts as a patch: anything the caller omits keeps its current URL value.
      update((params) => {
        params.set("page", "1");
        if (next.pageSize !== undefined) writeParam(params, "pageSize", next.pageSize);
        if (next.search !== undefined) writeParam(params, "search", next.search);
        if (next.sortBy !== undefined) writeParam(params, "sortBy", next.sortBy);
        if (next.sortDir !== undefined) writeParam(params, "sortDir", next.sortDir);
        for (const key of patchKeys) {
          if (coreParams.has(key)) continue;
          writeParam(params, key, patchFilters[key] ?? defaultFilterValues[key]);
        }
      });
    },
    [defaultFilterValues, update],
  );

  const clearFilters = useCallback(
    (overrides: ListStatePatch<F> = {}) => {
      const overrideFilters = (overrides.filters ?? {}) as Record<string, FilterValue>;
      const overrideKeys = Object.keys(overrideFilters);
      setKnownFilterKeys((current) => {
        const missing = overrideKeys.filter((key) => !current.includes(key));
        return missing.length > 0 ? [...current, ...missing] : current;
      });
      update((params) => {
        params.set("page", "1");
        writeParam(params, "pageSize", overrides.pageSize ?? defaultPageSize);
        writeParam(params, "search", overrides.search ?? defaultSearch);
        writeParam(params, "sortBy", overrides.sortBy ?? defaults.sortBy);
        writeParam(params, "sortDir", overrides.sortDir ?? defaults.sortDir);
        for (const key of new Set([...knownFilterKeys, ...overrideKeys])) {
          if (coreParams.has(key)) continue;
          writeParam(params, key, overrideFilters[key] ?? defaultFilterValues[key]);
        }
      });
    },
    [
      knownFilterKeys,
      defaultPageSize,
      defaultSearch,
      defaults.sortBy,
      defaults.sortDir,
      defaultFilterValues,
      update,
    ],
  );

  const listParams = useMemo<ListParams & Partial<F>>(
    () => ({ page, pageSize, search: search || undefined, sortBy, sortDir, ...filters }),
    [page, pageSize, search, sortBy, sortDir, filters],
  );

  return {
    page,
    pageSize,
    search,
    sortBy,
    sortDir,
    filters,
    setPage,
    applyFilters,
    clearFilters,
    listParams,
  };
}
