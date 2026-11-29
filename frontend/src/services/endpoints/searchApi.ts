import { baseApi } from "../baseApi";

export interface GlobalSearchResult {
  entityType: "Property" | "Tenant" | "Unit" | "Lease" | "Payment";
  id: number;
  title: string;
  subtitle: string;
  href: string;
}

export const searchApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    search: build.query<GlobalSearchResult[], string>({
      query: (query) => ({ url: `/search?query=${encodeURIComponent(query)}` }),
    }),
  }),
});

export const { useSearchQuery } = searchApi;
