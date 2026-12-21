import { baseApi } from "../baseApi";
import type { ListParams, PagedResult } from "../../types/paging";
import { queryString } from "../../types/paging";

export interface MaintenanceItem {
  id: number;
  code?: string;
  propertyId: number;
  unitId?: number | null;
  tenantId?: number | null;
  propertyName?: string | null;
  unitNumber?: string | null;
  tenantName?: string | null;
  tenantEmail?: string | null;
  title: string;
  description?: string | null;
  priority: number; // enum
  status: number; // enum
  createdAtUtc: string;
  updatedAtUtc?: string | null;
}
export interface MaintenanceCreate {
  propertyId: number;
  unitId?: number;
  tenantId?: number;
  title: string;
  description?: string;
  priority: number;
}
export interface MaintenanceUpdate {
  title: string;
  description?: string;
  priority: number;
  status: number;
  updatedAtUtc?: string | null;
}

export interface MaintenanceAttachment {
  id: number;
  maintenanceRequestId: number;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedBy?: string | null;
  createdAtUtc: string;
}

export const maintenanceApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    listMaintenance: b.query<
      PagedResult<MaintenanceItem>,
      (ListParams & { propertyId?: number; unitId?: number; tenantId?: number }) | void
    >({
      query: (params) => ({ url: `/maintenance${queryString({ ...(params || {}) })}` }),
      providesTags: (result) => [
        ...(result?.items ?? []).map((m) => ({ type: "Maintenance" as const, id: m.id })),
        { type: "Maintenance" as const, id: "LIST" },
      ],
    }),
    getMaintenance: b.query<MaintenanceItem, number>({
      query: (id) => ({ url: `/maintenance/${id}` }),
      providesTags: (_res, _err, id) => [{ type: "Maintenance" as const, id }],
    }),
    createMaintenance: b.mutation<MaintenanceItem, MaintenanceCreate>({
      query: (body) => ({ url: "/maintenance", method: "POST", body }),
      invalidatesTags: [
        { type: "Maintenance", id: "LIST" },
        "Dashboard",
        { type: "Audit", id: "LIST" },
      ],
    }),
    updateMaintenance: b.mutation<MaintenanceItem, { id: number; body: MaintenanceUpdate }>({
      query: ({ id, body }) => ({ url: `/maintenance/${id}`, method: "PUT", body }),
      invalidatesTags: (_r, _e, a) => [
        { type: "Maintenance", id: a.id },
        { type: "Maintenance", id: "LIST" },
        "Dashboard",
        { type: "Audit", id: "LIST" },
      ],
    }),
    deleteMaintenance: b.mutation<void, number>({
      query: (id) => ({ url: `/maintenance/${id}`, method: "DELETE" }),
      invalidatesTags: (_r, _e, id) => [
        { type: "Maintenance", id },
        { type: "Maintenance", id: "LIST" },
        "Dashboard",
        { type: "Audit", id: "LIST" },
      ],
    }),
    listMaintenanceAttachments: b.query<MaintenanceAttachment[], number>({
      query: (id) => ({ url: `/maintenance/${id}/attachments` }),
      providesTags: (_r, _e, id) => [{ type: "Maintenance", id: `ATTACHMENTS-${id}` }],
    }),
    uploadMaintenanceAttachment: b.mutation<MaintenanceAttachment, { id: number; file: File }>({
      query: ({ id, file }) => {
        const body = new FormData();
        body.append("file", file);
        return { url: `/maintenance/${id}/attachments`, method: "POST", body };
      },
      invalidatesTags: (_r, _e, { id }) => [
        { type: "Maintenance", id: `ATTACHMENTS-${id}` },
        { type: "Audit", id: "LIST" },
      ],
    }),
    deleteMaintenanceAttachment: b.mutation<void, { id: number; attachmentId: number }>({
      query: ({ id, attachmentId }) => ({
        url: `/maintenance/${id}/attachments/${attachmentId}`,
        method: "DELETE",
      }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: "Maintenance", id: `ATTACHMENTS-${id}` },
        { type: "Audit", id: "LIST" },
      ],
    }),
  }),
});

export const {
  useListMaintenanceQuery,
  useGetMaintenanceQuery,
  useCreateMaintenanceMutation,
  useUpdateMaintenanceMutation,
  useDeleteMaintenanceMutation,
  useListMaintenanceAttachmentsQuery,
  useUploadMaintenanceAttachmentMutation,
  useDeleteMaintenanceAttachmentMutation,
} = maintenanceApi;
