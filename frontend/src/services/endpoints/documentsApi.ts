import { baseApi } from "../baseApi";
import { queryString, type ListParams, type PagedResult } from "../../types/paging";

export interface LeaseAgreement {
  id: number;
  code?: string;
  leaseId: number;
  leaseCode?: string;
  tenantId: number;
  propertyId: number;
  unitId: number;
  status: string;
  version: number;
  propertyName: string;
  unitNumber: string;
  tenantName: string;
  tenantEmail: string;
  startDateUtc: string;
  endDateUtc: string;
  monthlyRent: number;
  securityDeposit: number;
  paymentDueDay: number;
  termsText: string;
  contentSha256: string;
  issuedAtUtc?: string | null;
  expiresAtUtc?: string | null;
  managerSignerName?: string | null;
  managerSignedAtUtc?: string | null;
  tenantSignerName?: string | null;
  tenantSignedAtUtc?: string | null;
  tenantConsentText?: string | null;
  tenantConsentAtUtc?: string | null;
  voidedAtUtc?: string | null;
  voidReason?: string | null;
  createdBy: string;
  createdAtUtc: string;
  updatedAtUtc?: string | null;
}

export type LeaseAgreementCreate = {
  leaseId: number;
  paymentDueDay?: number;
};

export type LeaseAgreementUpdate = {
  startDateUtc: string;
  endDateUtc: string;
  monthlyRent: number;
  securityDeposit: number;
  paymentDueDay: number;
  termsText: string;
};

export type LeaseAgreementRenew = {
  startDateUtc?: string;
  endDateUtc?: string;
  monthlyRent?: number;
  securityDeposit?: number;
  paymentDueDay?: number;
  termsText?: string;
};

export type RenewDocumentArg =
  | number
  | {
      id: number;
      body?: LeaseAgreementRenew;
    };

export type DocumentListParams = ListParams & {
  status?: string;
  propertyId?: number;
  tenantId?: number;
  leaseId?: number;
};

export const documentsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listDocuments: build.query<PagedResult<LeaseAgreement>, DocumentListParams | void>({
      query: (params) => ({ url: `/documents${queryString({ ...(params || {}) })}` }),
      providesTags: (result) => [
        ...(result?.items ?? []).map((d) => ({ type: "Document" as const, id: d.id })),
        { type: "Document" as const, id: "LIST" },
      ],
    }),
    getDocument: build.query<LeaseAgreement, number>({
      query: (id) => ({ url: `/documents/${id}` }),
      providesTags: (_result, _error, id) => [{ type: "Document" as const, id }],
    }),
    createDocument: build.mutation<LeaseAgreement, LeaseAgreementCreate>({
      query: (body) => ({ url: "/documents", method: "POST", body }),
      invalidatesTags: [
        { type: "Document" as const, id: "LIST" },
        { type: "Audit" as const, id: "LIST" },
      ],
    }),
    updateDocument: build.mutation<LeaseAgreement, { id: number; body: LeaseAgreementUpdate }>({
      query: ({ id, body }) => ({ url: `/documents/${id}`, method: "PUT", body }),
      invalidatesTags: (_result, _error, arg) => [
        { type: "Document" as const, id: arg.id },
        { type: "Document" as const, id: "LIST" },
        { type: "Audit" as const, id: "LIST" },
      ],
    }),
    issueDocument: build.mutation<LeaseAgreement, { id: number; managerSignerName?: string }>({
      query: ({ id, managerSignerName }) => ({
        url: `/documents/${id}/issue`,
        method: "POST",
        body: { managerSignerName },
      }),
      invalidatesTags: (_result, _error, arg) => [
        { type: "Document" as const, id: arg.id },
        { type: "Document" as const, id: "LIST" },
        { type: "Document" as const, id: "PORTAL" },
        { type: "Audit" as const, id: "LIST" },
      ],
    }),
    voidDocument: build.mutation<LeaseAgreement, { id: number; reason: string }>({
      query: ({ id, reason }) => ({
        url: `/documents/${id}/void`,
        method: "POST",
        body: { reason },
      }),
      invalidatesTags: (_result, _error, arg) => [
        { type: "Document" as const, id: arg.id },
        { type: "Document" as const, id: "LIST" },
        { type: "Document" as const, id: "PORTAL" },
        { type: "Audit" as const, id: "LIST" },
      ],
    }),
    renewDocument: build.mutation<LeaseAgreement, RenewDocumentArg>({
      query: (arg) => {
        const id = typeof arg === "number" ? arg : arg.id;
        const body = typeof arg === "number" ? {} : (arg.body ?? {});
        return { url: `/documents/${id}/renew`, method: "POST", body };
      },
      invalidatesTags: (_result, _error, arg) => {
        const id = typeof arg === "number" ? arg : arg.id;
        return [
          { type: "Document" as const, id },
          { type: "Document" as const, id: "LIST" },
          { type: "Document" as const, id: "PORTAL" },
          { type: "Audit" as const, id: "LIST" },
        ];
      },
    }),
  }),
});

export const {
  useListDocumentsQuery,
  useGetDocumentQuery,
  useCreateDocumentMutation,
  useUpdateDocumentMutation,
  useIssueDocumentMutation,
  useVoidDocumentMutation,
  useRenewDocumentMutation,
} = documentsApi;
