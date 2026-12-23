import { baseApi } from "../baseApi";
import type { ListParams, PagedResult } from "../../types/paging";
import { queryString } from "../../types/paging";

export interface Unit {
  id: number;
  code?: string;
  propertyId: number;
  propertyName?: string | null;
  unitNumber: string;
  bedrooms: number;
  bathrooms: number;
  rent: number;
  sizeSqFt: number;
  isOccupied: boolean;
  concurrencyStamp?: string;
}
export type UnitCreate = Omit<Unit, "id" | "isOccupied" | "concurrencyStamp">;
export type UnitUpdate = UnitCreate & { concurrencyStamp?: string };

export const unitsApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    listUnits: b.query<PagedResult<Unit>, (ListParams & { propertyId?: number }) | void>({
      query: (params) => ({ url: `/units${queryString({ ...(params || {}) })}` }),
      providesTags: (result) => [
        ...(result?.items ?? []).map((u) => ({ type: "Unit" as const, id: u.id })),
        { type: "Unit" as const, id: "LIST" },
      ],
    }),
    getUnit: b.query<Unit, number>({
      query: (id) => ({ url: `/units/${id}` }),
      providesTags: (_res, _err, id) => [{ type: "Unit" as const, id }],
    }),
    createUnit: b.mutation<Unit, UnitCreate>({
      query: (body) => ({ url: "/units", method: "POST", body }),
      invalidatesTags: [{ type: "Unit", id: "LIST" }, "Dashboard", { type: "Audit", id: "LIST" }],
    }),
    updateUnit: b.mutation<Unit, { id: number; body: UnitUpdate }>({
      query: ({ id, body }) => ({ url: `/units/${id}`, method: "PUT", body }),
      invalidatesTags: (_res, _err, arg) => [
        { type: "Unit", id: arg.id },
        { type: "Unit", id: "LIST" },
        { type: "Maintenance", id: "LIST" },
        "Dashboard",
        { type: "Audit", id: "LIST" },
      ],
    }),
    deleteUnit: b.mutation<void, number>({
      query: (id) => ({ url: `/units/${id}`, method: "DELETE" }),
      invalidatesTags: (_res, _err, id) => [
        { type: "Unit", id },
        { type: "Unit", id: "LIST" },
        "Dashboard",
        { type: "Audit", id: "LIST" },
      ],
    }),
  }),
});

export const {
  useListUnitsQuery,
  useGetUnitQuery,
  useCreateUnitMutation,
  useUpdateUnitMutation,
  useDeleteUnitMutation,
} = unitsApi;
