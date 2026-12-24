import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import type { PagedResult } from "../types/paging";

export type BaseQueryFn = (arg: {
  url: string;
}) => Promise<
  { data: unknown; error?: undefined } | { error: FetchBaseQueryError; data?: undefined }
>;

export async function fetchAllPages<T>(
  fetchWithBQ: BaseQueryFn,
  buildUrl: (page: number) => string,
): Promise<{ data: T[] } | { error: FetchBaseQueryError }> {
  const items: T[] = [];
  let page = 1;
  while (true) {
    const res = await fetchWithBQ({ url: buildUrl(page) });
    if (res.error) return { error: res.error };
    const paged = res.data as PagedResult<T>;
    items.push(...paged.items);
    if (items.length >= paged.total || paged.items.length === 0) {
      return { data: items };
    }
    page += 1;
  }
}
