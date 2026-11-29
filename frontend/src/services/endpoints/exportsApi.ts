import { baseApi } from "../baseApi";
import { queryString } from "../../types/paging";

export type ExportEntity =
  "properties" | "tenants" | "units" | "leases" | "payments" | "maintenance" | "audit";

export type ExportParams = Record<string, string | number | boolean | undefined | null>;

export const exportsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    exportCsv: build.query<string, { entity: ExportEntity; params?: ExportParams }>({
      query: ({ entity, params }) => ({
        url: `/exports/${entity}${queryString(params ?? {})}`,
        responseType: "text",
      }),
    }),
  }),
});

export const { useLazyExportCsvQuery } = exportsApi;
