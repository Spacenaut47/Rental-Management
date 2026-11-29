import { baseApi } from "../baseApi";
import type { ListParams, PagedResult } from "../../types/paging";
import { queryString } from "../../types/paging";

export type AuditItem = {
  id: number;
  actor: string;
  action: string;
  entityName: string;
  entityId?: number | null;
  details?: string | null;
  atUtc: string;
};

export const adminApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listAudit: build.query<PagedResult<AuditItem>, ListParams & { entity?: string }>({
      query: (params) => ({ url: `/admin/audit${queryString({ ...params })}` }),
      providesTags: (result) => [
        ...(result?.items ?? []).map((entry) => ({ type: "Audit" as const, id: entry.id })),
        { type: "Audit" as const, id: "LIST" },
      ],
    }),
  }),
});

export const { useListAuditQuery } = adminApi;
