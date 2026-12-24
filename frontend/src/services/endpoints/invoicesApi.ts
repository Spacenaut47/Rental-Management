import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { baseApi } from "../baseApi";
import type { ListParams, PagedResult } from "../../types/paging";
import { queryString } from "../../types/paging";
import type { Payment } from "./paymentsApi";

type BaseQueryFn = (arg: {
  url: string;
}) => Promise<
  { data: unknown; error?: undefined } | { error: FetchBaseQueryError; data?: undefined }
>;

async function fetchAllPages<T>(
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

export interface RentInvoice {
  id: number;
  code?: string;
  leaseId: number;
  leaseCode?: string;
  propertyId?: number | null;
  propertyName?: string | null;
  unitNumber?: string | null;
  tenantName?: string | null;
  type: number;
  billingPeriodStart: string;
  billingPeriodEnd: string;
  dueDate: string;
  amount: number;
  amountPaid: number;
  balanceDue: number;
  status: number;
  isOverdue: boolean;
  description?: string | null;
  createdAtUtc: string;
  voidedAtUtc?: string | null;
  concurrencyStamp: string;
}

export interface RentInvoiceCreate {
  leaseId: number;
  type: number;
  billingPeriodStart: string;
  billingPeriodEnd: string;
  dueDate: string;
  amount: number;
  description?: string;
}

export interface LeaseLedgerBalance {
  leaseId: number;
  totalCharged: number;
  totalPaid: number;
  balanceDue: number;
  overdueBalance: number;
  creditBalance: number;
}

export interface RentInvoiceListParams extends ListParams {
  leaseId?: number;
  propertyId?: number;
  tenantId?: number;
  status?: number;
  type?: number;
  overdueOnly?: boolean;
  openOnly?: boolean;
}

export const invoicesApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    listInvoices: b.query<PagedResult<RentInvoice>, RentInvoiceListParams | void>({
      query: (params) => ({
        url: `/invoices${queryString((params ?? {}) as Record<string, string | number | boolean | null | undefined>)}`,
      }),
      providesTags: (result) => [
        ...(result?.items ?? []).map((inv) => ({ type: "Invoice" as const, id: inv.id })),
        { type: "Invoice" as const, id: "LIST" },
      ],
    }),
    getInvoice: b.query<RentInvoice, number>({
      query: (id) => ({ url: `/invoices/${id}` }),
      providesTags: (_res, _err, id) => [{ type: "Invoice" as const, id }],
    }),
    getLeaseLedgerBalance: b.query<LeaseLedgerBalance, number>({
      query: (leaseId) => ({ url: `/invoices/lease/${leaseId}/balance` }),
      providesTags: (_res, _err, leaseId) => [{ type: "Invoice" as const, id: `BAL-${leaseId}` }],
    }),
    getLeaseLedger: b.query<{ invoices: RentInvoice[]; payments: Payment[] }, number>({
      async queryFn(leaseId, _api, _extraOptions, fetchWithBQ) {
        const [invRes, payRes] = await Promise.all([
          fetchAllPages<RentInvoice>(
            fetchWithBQ as BaseQueryFn,
            (page) => `/invoices?leaseId=${leaseId}&page=${page}&pageSize=200`,
          ),
          fetchAllPages<Payment>(
            fetchWithBQ as BaseQueryFn,
            (page) => `/payments/lease/${leaseId}?page=${page}&pageSize=200`,
          ),
        ]);
        if ("error" in invRes) return { error: invRes.error };
        if ("error" in payRes) return { error: payRes.error };
        return { data: { invoices: invRes.data, payments: payRes.data } };
      },
      providesTags: (_res, _err, leaseId) => [
        { type: "Invoice" as const, id: "LIST" },
        { type: "Invoice" as const, id: `BAL-${leaseId}` },
        { type: "Payment" as const, id: `LEASE-${leaseId}` },
        { type: "Payment" as const, id: "LIST" },
      ],
    }),
    createInvoice: b.mutation<RentInvoice, RentInvoiceCreate>({
      query: (body) => ({ url: "/invoices", method: "POST", body }),
      invalidatesTags: (_res, _err, body) => [
        { type: "Invoice", id: "LIST" },
        { type: "Invoice", id: `BAL-${body.leaseId}` },
        { type: "Payment", id: "LIST" },
        { type: "Payment", id: "SUMMARY" },
        "Dashboard",
        { type: "Audit", id: "LIST" },
      ],
    }),
    voidInvoice: b.mutation<
      RentInvoice,
      { id: number; leaseId: number; concurrencyStamp?: string }
    >({
      query: ({ id, concurrencyStamp }) => ({
        url: `/invoices/${id}/void`,
        method: "POST",
        body: { concurrencyStamp },
      }),
      invalidatesTags: (_res, _err, { id, leaseId }) => [
        { type: "Invoice", id },
        { type: "Invoice", id: "LIST" },
        { type: "Invoice", id: `BAL-${leaseId}` },
        { type: "Payment", id: "LIST" },
        { type: "Payment", id: "SUMMARY" },
        "Dashboard",
        { type: "Audit", id: "LIST" },
      ],
    }),
  }),
});

export const {
  useListInvoicesQuery,
  useGetInvoiceQuery,
  useGetLeaseLedgerBalanceQuery,
  useGetLeaseLedgerQuery,
  useCreateInvoiceMutation,
  useVoidInvoiceMutation,
} = invoicesApi;
