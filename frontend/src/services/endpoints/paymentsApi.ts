import { baseApi } from "../baseApi";
import { fetchAllPages, type BaseQueryFn } from "../pagination";
import type { ListParams, PagedResult } from "../../types/paging";
import { queryString } from "../../types/paging";

export interface Payment {
  id: number;
  code?: string;
  leaseId: number;
  leaseCode?: string;
  propertyId?: number | null;
  propertyName?: string | null;
  unitNumber?: string | null;
  tenantName?: string | null;
  tenantEmail?: string | null;
  paidOnUtc: string;
  amount: number;
  allocatedAmount?: number;
  unallocatedAmount?: number;
  method: number; // enum
  reference?: string | null;
  notes?: string | null;
}
export interface PaymentCreate {
  leaseId: number;
  invoiceId?: number;
  idempotencyKey?: string;
  amount: number;
  paidOnUtc?: string;
  method: number;
  reference?: string;
  notes?: string;
}
export interface PaymentUpdate {
  amount: number;
  method: number;
  reference?: string;
  notes?: string;
}
export interface PaymentSummary {
  collected: number;
  pending: number;
  overdue: number;
  paymentCount: number;
}
export interface PaymentListParams extends ListParams {
  propertyId?: number;
  leaseId?: number;
  tenantId?: number;
  method?: number;
  fromUtc?: string;
  toUtc?: string;
}
export type PaymentMutation = { id: number; leaseId: number; body: PaymentUpdate };

export const paymentsApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    listPayments: b.query<PagedResult<Payment>, PaymentListParams | void>({
      query: (params) => ({
        url: `/payments${queryString((params ?? {}) as Record<string, string | number | boolean | null | undefined>)}`,
      }),
      providesTags: (result) => [
        ...(result?.items ?? []).map((p) => ({ type: "Payment" as const, id: p.id })),
        { type: "Payment" as const, id: "LIST" },
      ],
    }),
    listAllPayments: b.query<Payment[], Omit<PaymentListParams, "page" | "pageSize"> | void>({
      async queryFn(params, _api, _extraOptions, fetchWithBQ) {
        return fetchAllPages<Payment>(
          fetchWithBQ as BaseQueryFn,
          (page) =>
            `/payments${queryString({ ...(params ?? {}), page, pageSize: 200 } as Record<string, string | number | boolean | null | undefined>)}`,
        );
      },
      providesTags: (result) =>
        result && result.length > 0
          ? [
              { type: "Payment" as const, id: "LIST" },
              ...result.map((p) => ({ type: "Payment" as const, id: p.id })),
            ]
          : [{ type: "Payment" as const, id: "LIST" }],
    }),
    getPaymentSummary: b.query<
      PaymentSummary,
      Omit<PaymentListParams, "page" | "pageSize" | "search" | "sortBy" | "sortDir"> | void
    >({
      query: (params) => ({
        url: `/payments/summary${queryString((params ?? {}) as Record<string, string | number | boolean | null | undefined>)}`,
      }),
      providesTags: [{ type: "Payment" as const, id: "SUMMARY" }],
    }),
    listPaymentsForLease: b.query<PagedResult<Payment>, { leaseId: number } & ListParams>({
      query: ({ leaseId, ...params }) => ({
        url: `/payments/lease/${leaseId}${queryString(params)}`,
      }),
      providesTags: (result, _err, { leaseId }) => [
        ...(result?.items ?? []).map((p) => ({ type: "Payment" as const, id: p.id })),
        { type: "Payment" as const, id: `LEASE-${leaseId}` },
      ],
    }),
    getPayment: b.query<Payment, number>({
      query: (id) => ({ url: `/payments/${id}` }),
      providesTags: (_res, _err, id) => [{ type: "Payment" as const, id }],
    }),
    totalPaidForLease: b.query<number, number>({
      query: (leaseId) => ({ url: `/payments/lease/${leaseId}/total` }),
      providesTags: (_r, _e, leaseId) => [{ type: "Payment", id: `TOTAL-${leaseId}` }],
    }),
    createPayment: b.mutation<Payment, PaymentCreate>({
      query: ({ idempotencyKey, ...body }) => ({
        url: "/payments",
        method: "POST",
        body,
        headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
      }),
      invalidatesTags: (_r, _e, body) => [
        { type: "Payment", id: "LIST" },
        { type: "Payment", id: "SUMMARY" },
        { type: "Payment", id: `LEASE-${body.leaseId}` },
        { type: "Payment", id: `TOTAL-${body.leaseId}` },
        { type: "Invoice", id: "LIST" },
        { type: "Invoice", id: `BAL-${body.leaseId}` },
        "Dashboard",
        { type: "Audit", id: "LIST" },
      ],
    }),
    updatePayment: b.mutation<Payment, PaymentMutation>({
      query: ({ id, body }) => ({ url: `/payments/${id}`, method: "PUT", body }),
      invalidatesTags: (_r, _e, { id, leaseId }) => [
        { type: "Payment", id },
        { type: "Payment", id: "LIST" },
        { type: "Payment", id: "SUMMARY" },
        { type: "Payment", id: `LEASE-${leaseId}` },
        { type: "Payment", id: `TOTAL-${leaseId}` },
        { type: "Invoice", id: "LIST" },
        { type: "Invoice", id: `BAL-${leaseId}` },
        "Dashboard",
        { type: "Audit", id: "LIST" },
      ],
    }),
    deletePayment: b.mutation<void, Omit<PaymentMutation, "body">>({
      query: ({ id }) => ({ url: `/payments/${id}`, method: "DELETE" }),
      invalidatesTags: (_r, _e, { id, leaseId }) => [
        { type: "Payment", id },
        { type: "Payment", id: "LIST" },
        { type: "Payment", id: "SUMMARY" },
        { type: "Payment", id: `LEASE-${leaseId}` },
        { type: "Payment", id: `TOTAL-${leaseId}` },
        { type: "Invoice", id: "LIST" },
        { type: "Invoice", id: `BAL-${leaseId}` },
        "Dashboard",
        { type: "Audit", id: "LIST" },
      ],
    }),
  }),
});

export const {
  useListPaymentsQuery,
  useListAllPaymentsQuery,
  useGetPaymentSummaryQuery,
  useListPaymentsForLeaseQuery,
  useGetPaymentQuery,
  useTotalPaidForLeaseQuery,
  useCreatePaymentMutation,
  useUpdatePaymentMutation,
  useDeletePaymentMutation,
} = paymentsApi;
