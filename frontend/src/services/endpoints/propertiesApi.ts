import { baseApi } from "../baseApi";
import type { Property, PropertyCreate } from "../../types/property";
import type { ListParams, PagedResult } from "../../types/paging";
import { queryString } from "../../types/paging";

export const propertiesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listProperties: build.query<PagedResult<Property>, ListParams | void>({
      query: (params) => ({ url: `/properties${queryString({ ...(params || {}) })}` }),
      providesTags: (result) => [
        ...(result?.items ?? []).map((p) => ({ type: "Property" as const, id: p.id })),
        { type: "Property" as const, id: "LIST" },
      ],
    }),
    getProperty: build.query<Property, number>({
      query: (id) => ({ url: `/properties/${id}` }),
      providesTags: (_res, _err, id) => [{ type: "Property", id }],
    }),
    createProperty: build.mutation<Property, PropertyCreate>({
      query: (body) => ({ url: "/properties", method: "POST", body }),
      invalidatesTags: [
        { type: "Property", id: "LIST" },
        "Dashboard",
        { type: "Audit", id: "LIST" },
      ],
    }),
    updateProperty: build.mutation<Property, { id: number; body: PropertyCreate }>({
      query: ({ id, body }) => ({ url: `/properties/${id}`, method: "PUT", body }),
      invalidatesTags: (_res, _err, args) => [
        { type: "Property", id: args.id },
        { type: "Property", id: "LIST" },
        { type: "Maintenance", id: "LIST" },
        { type: "Audit", id: "LIST" },
      ],
    }),
    deleteProperty: build.mutation<void, number>({
      query: (id) => ({ url: `/properties/${id}`, method: "DELETE" }),
      invalidatesTags: (_res, _err, id) => [
        { type: "Property", id },
        { type: "Property", id: "LIST" },
        "Dashboard",
        { type: "Audit", id: "LIST" },
      ],
    }),
  }),
});

export const {
  useListPropertiesQuery,
  useGetPropertyQuery,
  useCreatePropertyMutation,
  useUpdatePropertyMutation,
  useDeletePropertyMutation,
} = propertiesApi;
