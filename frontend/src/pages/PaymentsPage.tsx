import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import {
  useListPaymentsQuery,
  useGetPaymentSummaryQuery,
  useGetPaymentQuery,
  useTotalPaidForLeaseQuery,
  useCreatePaymentMutation,
  useUpdatePaymentMutation,
  useDeletePaymentMutation,
} from "../services/endpoints/paymentsApi";
import type { Payment, PaymentUpdate } from "../services/endpoints/paymentsApi";
import { useListLeasesQuery } from "../services/endpoints/leasesApi";
import { useListPropertiesQuery } from "../services/endpoints/propertiesApi";
import { useListTenantsQuery } from "../services/endpoints/tenantsApi";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { toastAdded } from "../features/toasts/toastSlice";
import Button from "../components/ui/Button";
import BulkActionBar from "../components/ui/BulkActionBar";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import DataTable, { type DataTableColumn } from "../components/ui/DataTable";
import FilterBar, { FilterSelect, type ActiveFilterChip } from "../components/ui/FilterBar";
import FormSheet from "../components/ui/FormSheet";
import PageToolbar from "../components/ui/PageToolbar";
import PaymentReceiptModal from "../components/payments/PaymentReceiptModal";
import StatCard from "../components/ui/StatCard";
import PaginationControls from "./PaginationControls";
import RoleGate from "../features/auth/RoleGate";
import { formatCurrency } from "../lib/currency";
import { getErrorMessage } from "../lib/errors";
import { runBulkDelete } from "../lib/bulk";
import {
  useListInvoicesQuery,
  useCreateInvoiceMutation,
  useVoidInvoiceMutation,
  type RentInvoice,
} from "../services/endpoints/invoicesApi";
import { Badge } from "../components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";
import {
  chargeTypeLabel,
  chargeTypeLabels,
  invoiceStatusLabel,
  paymentMethodLabel,
  paymentMethodLabels,
} from "../lib/labels";
import { useDismissedIds } from "../hooks/useDismissedIds";
import useDownloadCsv from "../hooks/useDownloadCsv";
import { useEditParam } from "../hooks/useEditParam";
import { useDeepLinkEditor } from "../hooks/useDeepLinkEditor";
import useListState from "../hooks/useListState";
import { useSelection } from "../hooks/useSelection";

const emptyForm: PaymentUpdate = { amount: 1200, method: 3, reference: "", notes: "" };

function todayInputValue() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

const defaultSort = { sortBy: "paidOnUtc", sortDir: "desc" } as const;
const pageSize = 20;

function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint32Array(2);
  crypto.getRandomValues(bytes);
  return `pay-${Date.now()}-${bytes[0].toString(36)}-${bytes[1].toString(36)}`;
}

type PaymentFilters = {
  leaseId?: number;
  propertyId?: number;
  tenantId?: number;
  method?: number;
  fromUtc?: string;
  toUtc?: string;
};
const defaultFilters: PaymentFilters = {
  leaseId: undefined,
  propertyId: undefined,
  tenantId: undefined,
  method: undefined,
  fromUtc: undefined,
  toUtc: undefined,
};

function PaymentFields({
  form,
  setForm,
  paidOn,
  setPaidOn,
  showPaidOn,
}: {
  form: PaymentUpdate;
  setForm: (next: PaymentUpdate) => void;
  paidOn: string;
  setPaidOn: (next: string) => void;
  showPaidOn: boolean;
}) {
  const update = <K extends keyof PaymentUpdate>(key: K, value: PaymentUpdate[K]) =>
    setForm({ ...form, [key]: value });

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="field">
        <label htmlFor="payment-amount" className="field-label">
          Amount (USD)
        </label>
        <input
          id="payment-amount"
          className="field-input"
          type="number"
          min={0.01}
          step="0.01"
          value={form.amount}
          onChange={(e) => update("amount", Number(e.target.value))}
        />
      </div>
      {showPaidOn && (
        <div className="field">
          <label htmlFor="payment-paid-on" className="field-label">
            Paid on
          </label>
          <input
            id="payment-paid-on"
            className="field-input"
            type="date"
            max={todayInputValue()}
            value={paidOn}
            onChange={(e) => setPaidOn(e.target.value)}
          />
        </div>
      )}
      <div className="field">
        <label htmlFor="payment-method" className="field-label">
          Method
        </label>
        <select
          id="payment-method"
          className="field-input"
          value={form.method}
          onChange={(e) => update("method", Number(e.target.value))}
        >
          {Object.entries(paymentMethodLabels).map(([value, name]) => (
            <option key={value} value={Number(value)}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="payment-ref" className="field-label">
          Reference (optional)
        </label>
        <input
          id="payment-ref"
          className="field-input"
          placeholder="e.g., NEFT-9485"
          value={form.reference ?? ""}
          onChange={(e) => update("reference", e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="payment-notes" className="field-label">
          Notes (optional)
        </label>
        <input
          id="payment-notes"
          className="field-input"
          placeholder="Add a note"
          value={form.notes ?? ""}
          onChange={(e) => update("notes", e.target.value)}
        />
      </div>
    </div>
  );
}

export default function PaymentsPage() {
  const dispatch = useAppDispatch();
  const role = useAppSelector((state) => state.auth.user?.role);
  const canManage = role === "Admin" || role === "Manager";
  const canDelete = role === "Admin";
  const {
    page,
    search,
    sortBy,
    sortDir,
    filters,
    setPage,
    applyFilters,
    clearFilters,
    listParams,
  } = useListState<PaymentFilters>({ pageSize, ...defaultSort, filters: defaultFilters });
  const [pendingDelete, setPendingDelete] = useState<
    { kind: "single"; id: number } | { kind: "bulk"; ids: number[] } | null
  >(null);
  const [editing, setEditing] = useState<Payment | "new" | null>(null);
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);
  const [form, setForm] = useState<PaymentUpdate>(emptyForm);
  const [formLeaseId, setFormLeaseId] = useState<number>(0);
  const [formInvoiceId, setFormInvoiceId] = useState<number>(0);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(newIdempotencyKey);
  const [paidOn, setPaidOn] = useState(todayInputValue);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<"payments" | "invoices">("payments");
  const [issuingInvoice, setIssuingInvoice] = useState(false);
  const [invoiceForm, setInvoiceForm] = useState(() => ({
    leaseId: 0,
    type: 1,
    billingPeriodStart: todayInputValue().slice(0, 8) + "01",
    billingPeriodEnd: todayInputValue(),
    dueDate: todayInputValue(),
    amount: 1200,
    description: "",
  }));
  const [invoiceError, setInvoiceError] = useState("");

  const { data: leasesData } = useListLeasesQuery({ pageSize: 200 });
  const { data: propertiesData } = useListPropertiesQuery({ pageSize: 200 });
  const { data: tenantsData } = useListTenantsQuery({ pageSize: 200 });
  const leases = leasesData?.items ?? [];
  const properties = propertiesData?.items ?? [];
  const tenants = tenantsData?.items ?? [];
  const selectedLeaseId = filters.leaseId && filters.leaseId > 0 ? filters.leaseId : 0;

  const summaryParams = {
    propertyId: filters.propertyId,
    leaseId: selectedLeaseId || undefined,
    tenantId: filters.tenantId,
    method: filters.method,
    fromUtc: filters.fromUtc,
    toUtc: filters.toUtc,
  };
  const {
    data: summary,
    isLoading: summaryLoading,
    isError: summaryError,
    refetch: refetchSummary,
  } = useGetPaymentSummaryQuery(summaryParams, { refetchOnMountOrArgChange: true });

  const { data, isLoading, isError, refetch } = useListPaymentsQuery(
    { ...listParams, ...summaryParams },
    { refetchOnMountOrArgChange: true },
  );

  const { data: total } = useTotalPaidForLeaseQuery(selectedLeaseId, {
    skip: !selectedLeaseId,
  });
  const { editId, clearEditParam } = useEditParam();
  const { data: deepLinkPayment } = useGetPaymentQuery(editId ?? 0, {
    skip: editId === null || !canManage,
  });
  const [createPayment, { isLoading: creating }] = useCreatePaymentMutation();
  const [updatePayment, { isLoading: updating }] = useUpdatePaymentMutation();
  const [deletePayment] = useDeletePaymentMutation();
  const { dismiss, isDismissed } = useDismissedIds();
  const { selected, toggle, selectAll, clear } = useSelection(
    `${JSON.stringify(listParams)}:${selectedLeaseId}`,
  );
  const downloadCsv = useDownloadCsv();

  const payments = (data?.items ?? []).filter((payment) => !isDismissed(payment.id));

  const [invoicePage, setInvoicePage] = useState(1);
  const [formInvoicePage, setFormInvoicePage] = useState(1);
  const {
    data: invoicesData,
    isLoading: invoicesLoading,
    isError: invoicesError,
    refetch: refetchInvoices,
  } = useListInvoicesQuery({
    leaseId: selectedLeaseId || undefined,
    propertyId: filters.propertyId,
    tenantId: filters.tenantId,
    page: invoicePage,
    pageSize,
  });
  const effectiveFormLeaseId = selectedLeaseId || formLeaseId || leases[0]?.id || 0;
  const { data: formInvoicesData } = useListInvoicesQuery(
    {
      leaseId: effectiveFormLeaseId,
      openOnly: true,
      page: formInvoicePage,
      pageSize: 50,
      sortBy: "dueDate",
      sortDir: "asc",
    },
    { skip: editing !== "new" || effectiveFormLeaseId <= 0 },
  );
  const [createInvoice, { isLoading: creatingInvoice }] = useCreateInvoiceMutation();
  const [voidInvoice] = useVoidInvoiceMutation();
  const invoices = invoicesData?.items ?? [];
  const eligibleFormInvoices = (formInvoicesData?.items ?? []).filter(
    (inv) => inv.leaseId === effectiveFormLeaseId && inv.status !== 3 && inv.status !== 4,
  );

  const clearAll = () => {
    clearFilters({ filters: defaultFilters });
  };

  const openCreate = () => {
    setForm(emptyForm);
    setFormLeaseId(selectedLeaseId || leases[0]?.id || 0);
    setFormInvoiceId(0);
    setFormInvoicePage(1);
    setIdempotencyKey(newIdempotencyKey());
    setPaidOn(todayInputValue());
    setError("");
    setEditing("new");
  };

  const openEdit = (payment: Payment) => {
    if (!canManage) return;
    setForm({
      amount: payment.amount,
      method: payment.method,
      reference: payment.reference ?? "",
      notes: payment.notes ?? "",
    });
    setError("");
    setEditing(payment);
  };

  const closeEditor = () => {
    setEditing(null);
    setError("");
    clearEditParam();
  };

  const receipt = receiptPayment
    ? {
        payment: receiptPayment,
        tenantName: receiptPayment.tenantName ?? null,
        tenantEmail: receiptPayment.tenantEmail ?? null,
        propertyName: receiptPayment.propertyName ?? null,
        unitNumber: receiptPayment.unitNumber ?? null,
      }
    : null;

  const openReceipt = (payment: Payment) => {
    setReceiptPayment(payment);
  };

  useDeepLinkEditor(editId, deepLinkPayment, openEdit, (payment) => {
    applyFilters({ filters: { leaseId: payment.leaseId } });
  });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const targetLeaseId =
      editing === "new"
        ? selectedLeaseId || formLeaseId || leases[0]?.id || 0
        : (editing?.leaseId ?? 0);
    if (!targetLeaseId) return;
    setError("");
    try {
      if (editing === "new") {
        const paidOnUtc =
          paidOn && paidOn !== todayInputValue() ? `${paidOn}T00:00:00Z` : undefined;
        const eligibleIds = new Set(eligibleFormInvoices.map((inv) => inv.id));
        await createPayment({
          leaseId: targetLeaseId,
          invoiceId:
            formInvoiceId > 0 && eligibleIds.has(formInvoiceId) ? formInvoiceId : undefined,
          idempotencyKey,
          ...form,
          paidOnUtc,
        }).unwrap();
        dispatch(toastAdded("Payment recorded", "success"));
      } else if (editing) {
        await updatePayment({ id: editing.id, leaseId: editing.leaseId, body: form }).unwrap();
        dispatch(toastAdded("Payment saved", "success"));
      }
      closeEditor();
    } catch (err) {
      setError(getErrorMessage(err, "Failed to save payment."));
    }
  };

  const confirmDelete = async () => {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target) return;
    try {
      if (target.kind === "single") {
        const rowLeaseId =
          payments.find((payment) => payment.id === target.id)?.leaseId ?? selectedLeaseId;
        await deletePayment({ id: target.id, leaseId: rowLeaseId }).unwrap();
        dismiss(target.id);
        dispatch(toastAdded("Payment deleted", "success"));
        return;
      }

      const outcome = await runBulkDelete(
        target.ids,
        (id) => {
          const leaseId = payments.find((payment) => payment.id === id)?.leaseId ?? selectedLeaseId;
          return deletePayment({ id, leaseId }).unwrap();
        },
        "payment",
        "payments",
      );
      outcome.succeeded.forEach(dismiss);
      clear();
      dispatch(toastAdded(outcome.message, outcome.severity));
    } catch (err) {
      dispatch(
        toastAdded(
          getErrorMessage(
            err,
            target.kind === "single" ? "Failed to delete payment." : "Failed to delete payments.",
          ),
          "error",
        ),
      );
    }
  };

  const exportCsv = () => {
    void downloadCsv("payments", { ...listParams, ...summaryParams }, "payments").catch((err) => {
      dispatch(toastAdded(getErrorMessage(err, "Failed to export payments CSV."), "error"));
    });
  };

  const activeFilters: ActiveFilterChip[] = [];
  if (filters.propertyId !== undefined) {
    const prop = properties.find((p) => p.id === filters.propertyId);
    activeFilters.push({
      key: "propertyId",
      label: "Property",
      value: prop ? prop.name : `#${filters.propertyId}`,
      onRemove: () => applyFilters({ filters: { propertyId: undefined } }),
    });
  }
  if (filters.tenantId !== undefined) {
    const t = tenants.find((item) => item.id === filters.tenantId);
    activeFilters.push({
      key: "tenantId",
      label: "Tenant",
      value: t ? `${t.firstName} ${t.lastName}` : `#${filters.tenantId}`,
      onRemove: () => applyFilters({ filters: { tenantId: undefined } }),
    });
  }
  if (filters.method !== undefined) {
    activeFilters.push({
      key: "method",
      label: "Method",
      value: paymentMethodLabel(filters.method),
      onRemove: () => applyFilters({ filters: { method: undefined } }),
    });
  }
  if (filters.fromUtc) {
    activeFilters.push({
      key: "fromUtc",
      label: "From",
      value: filters.fromUtc.slice(0, 10),
      onRemove: () => applyFilters({ filters: { fromUtc: undefined } }),
    });
  }
  if (filters.toUtc) {
    activeFilters.push({
      key: "toUtc",
      label: "To",
      value: filters.toUtc.slice(0, 10),
      onRemove: () => applyFilters({ filters: { toUtc: undefined } }),
    });
  }

  const allSelected = payments.length > 0 && payments.every((payment) => selected.has(payment.id));
  const pendingCount =
    pendingDelete?.kind === "bulk" ? pendingDelete.ids.length : pendingDelete ? 1 : 0;
  const pendingLabel = pendingCount === 1 ? "payment" : "payments";

  const columns: DataTableColumn<Payment>[] = [
    {
      id: "payment",
      header: "Payment",
      sortable: true,
      sortKey: "id",
      cell: (payment) => {
        const lease = leases.find((item) => item.id === payment.leaseId);
        const propertyId = payment.propertyId ?? lease?.propertyId ?? null;
        const tenantId = lease?.tenantId ?? null;
        return (
          <div className="min-w-0">
            <p className="font-medium text-ink">{payment.code ?? `Payment #${payment.id}`}</p>
            <p className="text-xs text-muted">{paymentMethodLabel(payment.method)}</p>
            {propertyId || tenantId ? (
              <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted">
                {propertyId ? (
                  <Link
                    to={`/properties/${propertyId}`}
                    className="rounded-sm text-brand hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                  >
                    {payment.propertyName ?? `Property #${propertyId}`}
                    {payment.unitNumber ? ` · Unit ${payment.unitNumber}` : ""}
                  </Link>
                ) : null}
                {tenantId ? (
                  <Link
                    to={`/tenants/${tenantId}`}
                    className="rounded-sm text-brand hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                  >
                    {payment.tenantName ?? `Tenant #${tenantId}`}
                  </Link>
                ) : null}
              </p>
            ) : null}
          </div>
        );
      },
    },
    {
      id: "amount",
      header: "Amount",
      sortable: true,
      sortKey: "amount",
      align: "right",
      cell: (payment) => formatCurrency(payment.amount),
    },
    {
      id: "paidOnUtc",
      header: "Paid on",
      sortable: true,
      sortKey: "paidOnUtc",
      hideOnMobile: true,
      cell: (payment) => new Date(payment.paidOnUtc).toLocaleString(),
    },
    {
      id: "reference",
      header: "Reference / notes",
      hideOnMobile: true,
      cell: (payment) => [payment.reference, payment.notes].filter(Boolean).join(" • ") || "—",
    },
    {
      id: "actions",
      header: "Actions",
      align: "right",
      cell: (payment: Payment) => (
        <div className="flex flex-wrap justify-end gap-1">
          <Button type="button" variant="ghost" size="sm" onClick={() => openReceipt(payment)}>
            View Receipt
          </Button>
          {canManage ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Edit payment ${payment.id}`}
                onClick={() => openEdit(payment)}
              >
                Edit
              </Button>
              <RoleGate allow={["Admin"]}>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Delete payment ${payment.id}`}
                  className="text-danger hover:bg-danger-soft"
                  onClick={() => setPendingDelete({ kind: "single", id: payment.id })}
                >
                  Delete
                </Button>
              </RoleGate>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
      <PageToolbar
        title="Payments"
        addLabel={canManage ? "Payment" : undefined}
        onAdd={canManage ? openCreate : undefined}
        actions={
          <Button
            type="button"
            variant="secondary"
            aria-label="Export payments CSV"
            onClick={exportCsv}
          >
            Export payments CSV
          </Button>
        }
      />

      {summaryError ? (
        <section
          aria-label="Payment summary"
          role="alert"
          className="mb-4 flex items-center justify-between rounded-card border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger-dark"
        >
          <span>Failed to load payment summary.</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void refetchSummary()}>
            Retry
          </Button>
        </section>
      ) : (
        <section
          aria-label="Payment summary"
          className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3"
        >
          <StatCard
            label="Collected"
            value={summary?.collected ?? 0}
            format={formatCurrency}
            hint={`${summary?.paymentCount ?? 0} payments recorded`}
            icon={CheckCircle2}
            loading={summaryLoading}
          />
          <StatCard
            label="Pending"
            value={summary?.pending ?? 0}
            format={formatCurrency}
            hint="Due within grace period"
            icon={Clock}
            loading={summaryLoading}
          />
          <StatCard
            label="Overdue"
            value={summary?.overdue ?? 0}
            format={formatCurrency}
            hint="Past due balance"
            icon={AlertTriangle}
            loading={summaryLoading}
          />
        </section>
      )}

      <FilterBar
        searchValue={search}
        onSearchChange={(value) => applyFilters({ search: value })}
        searchPlaceholder="Reference, notes, tenant or property"
        activeFilters={activeFilters}
        onClearAll={clearAll}
      >
        <FilterSelect
          label="Property"
          value={filters.propertyId !== undefined ? String(filters.propertyId) : "all"}
          onValueChange={(value) =>
            applyFilters({
              filters: { propertyId: value === "all" ? undefined : Number(value) },
            })
          }
          options={properties.map((p) => ({ value: String(p.id), label: p.name }))}
          allLabel="All properties"
        />
        <FilterSelect
          label="Tenant"
          value={filters.tenantId !== undefined ? String(filters.tenantId) : "all"}
          onValueChange={(value) =>
            applyFilters({
              filters: { tenantId: value === "all" ? undefined : Number(value) },
            })
          }
          options={tenants.map((t) => ({
            value: String(t.id),
            label: `${t.firstName} ${t.lastName}`,
          }))}
          allLabel="All tenants"
        />
        <FilterSelect
          label="Method"
          value={filters.method !== undefined ? String(filters.method) : "all"}
          onValueChange={(value) =>
            applyFilters({
              filters: { method: value === "all" ? undefined : Number(value) },
            })
          }
          options={Object.entries(paymentMethodLabels).map(([value, name]) => ({
            value,
            label: name,
          }))}
          allLabel="All methods"
        />
        <input
          type="date"
          aria-label="From date"
          className="field-input h-9 w-36 text-xs"
          value={filters.fromUtc ? filters.fromUtc.slice(0, 10) : ""}
          onChange={(e) =>
            applyFilters({
              filters: { fromUtc: e.target.value ? `${e.target.value}T00:00:00Z` : undefined },
            })
          }
        />
        <input
          type="date"
          aria-label="To date"
          className="field-input h-9 w-36 text-xs"
          value={filters.toUtc ? filters.toUtc.slice(0, 10) : ""}
          onChange={(e) =>
            applyFilters({
              filters: {
                toUtc: e.target.value ? `${e.target.value}T23:59:59.9999999Z` : undefined,
              },
            })
          }
        />
      </FilterBar>

      {canDelete ? (
        <BulkActionBar
          selectedCount={selected.size}
          allSelected={allSelected}
          onToggleAll={() =>
            allSelected ? clear() : selectAll(payments.map((payment) => payment.id))
          }
          onClear={clear}
          onDelete={() => setPendingDelete({ kind: "bulk", ids: Array.from(selected) })}
        />
      ) : null}

      <section className="mb-4 flex min-w-0 flex-wrap items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 shadow-xs">
        <label htmlFor="payments-lease-switcher" className="sr-only">
          Switch lease
        </label>
        <select
          id="payments-lease-switcher"
          className="field-input w-64 max-w-full"
          value={selectedLeaseId}
          disabled={leases.length === 0}
          onChange={(event) => {
            clear();
            const nextId = Number(event.target.value);
            applyFilters({
              filters: { leaseId: nextId > 0 ? nextId : undefined },
            });
          }}
        >
          <option value={0}>All leases (Portfolio)</option>
          {leases.map((lease) => (
            <option key={lease.id} value={lease.id}>
              Lease #{lease.id} — Unit #{lease.unitId} • Tenant #{lease.tenantId}
            </option>
          ))}
        </select>
        <h2 className="text-sm font-semibold text-ink-soft">
          {selectedLeaseId > 0
            ? `Payments for Lease #${selectedLeaseId}`
            : "All Portfolio Payments"}
        </h2>
        <span className="text-sm text-muted sm:ml-auto">
          {selectedLeaseId > 0
            ? `Total paid: ${formatCurrency(total ?? 0)}`
            : summaryError
              ? "Total collected: Unavailable"
              : `Total collected: ${formatCurrency(summary?.collected ?? 0)}`}
        </span>
      </section>

      <Tabs
        value={activeTab}
        onValueChange={(next) => setActiveTab(next === "invoices" ? "invoices" : "payments")}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="payments">Payments</TabsTrigger>
            <TabsTrigger value="invoices">Invoices &amp; Charges</TabsTrigger>
          </TabsList>
          {activeTab === "invoices" && canManage && leases.length > 0 ? (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setInvoiceForm((prev) => ({
                  ...prev,
                  leaseId: selectedLeaseId || leases[0]?.id || 0,
                }));
                setInvoiceError("");
                setIssuingInvoice(true);
              }}
            >
              Issue Charge
            </Button>
          ) : null}
        </div>

        <TabsContent value="payments">
          <DataTable
            title="Payments List"
            tableLabel="Payments"
            columns={columns}
            data={payments}
            sort={{ sortBy, sortDir }}
            onSortChange={(next) => applyFilters(next)}
            selection={
              canDelete
                ? {
                    selected,
                    onToggle: toggle,
                    getRowLabel: (payment) => `Select payment ${payment.id}`,
                  }
                : undefined
            }
            isLoading={isLoading}
            isError={isError}
            errorMessage="Failed to load payments."
            onRetry={() => void refetch()}
            emptyTitle="No payments found"
            emptyDescription={
              search
                ? "Try a different search term or clear the filters."
                : "Record a payment for this lease to get started."
            }
            emptyActionLabel={
              canManage && leases.length > 0 ? "Record your first payment" : undefined
            }
            onEmptyAction={canManage && leases.length > 0 ? openCreate : undefined}
          />

          <PaginationControls
            page={page}
            pageSize={pageSize}
            total={data?.total ?? 0}
            onPageChange={setPage}
          />
        </TabsContent>

        <TabsContent value="invoices">
          <DataTable<RentInvoice>
            title="Invoices & Charges"
            tableLabel="Invoices"
            columns={[
              {
                id: "code",
                header: "Invoice",
                cell: (inv) => (
                  <div>
                    <p className="font-medium text-ink">
                      {inv.code ?? `INV-${inv.id}`} · {chargeTypeLabel(inv.type)}
                    </p>
                    <p className="text-xs text-muted">
                      {inv.description ?? `Lease #${inv.leaseId}`}
                    </p>
                  </div>
                ),
              },
              {
                id: "dueDate",
                header: "Due date",
                cell: (inv) => inv.dueDate,
              },
              {
                id: "amount",
                header: "Amount",
                align: "right",
                cell: (inv) => formatCurrency(inv.amount),
              },
              {
                id: "balanceDue",
                header: "Balance due",
                align: "right",
                cell: (inv) => formatCurrency(inv.balanceDue),
              },
              {
                id: "status",
                header: "Status",
                cell: (inv) => (
                  <div className="flex flex-wrap gap-1">
                    <Badge
                      variant={
                        inv.status === 3
                          ? "success"
                          : inv.status === 4
                            ? "secondary"
                            : inv.isOverdue
                              ? "destructive"
                              : "warning"
                      }
                    >
                      {invoiceStatusLabel(inv.status)}
                    </Badge>
                  </div>
                ),
              },
              ...(canManage
                ? [
                    {
                      id: "actions",
                      header: "Actions",
                      align: "right" as const,
                      cell: (inv: RentInvoice) =>
                        inv.status !== 4 ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-danger hover:bg-danger-soft"
                            onClick={async () => {
                              try {
                                await voidInvoice({
                                  id: inv.id,
                                  leaseId: inv.leaseId,
                                  concurrencyStamp: inv.concurrencyStamp,
                                }).unwrap();
                                dispatch(toastAdded("Invoice voided", "success"));
                              } catch (err) {
                                dispatch(
                                  toastAdded(
                                    getErrorMessage(err, "Failed to void invoice."),
                                    "error",
                                  ),
                                );
                              }
                            }}
                          >
                            Void
                          </Button>
                        ) : null,
                    },
                  ]
                : []),
            ]}
            data={invoices}
            isLoading={invoicesLoading}
            isError={invoicesError}
            onRetry={() => void refetchInvoices()}
            emptyTitle="No invoices issued"
            emptyDescription="Issue a rent or fee charge to track itemized balances."
          />

          <PaginationControls
            page={invoicePage}
            pageSize={pageSize}
            total={invoicesData?.total ?? 0}
            onPageChange={setInvoicePage}
          />
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`Delete ${pendingLabel}`}
        message={`${pendingCount} ${pendingLabel} will be permanently removed. This action cannot be undone.`}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <PaymentReceiptModal
        open={receipt !== null}
        receipt={receipt}
        onClose={() => setReceiptPayment(null)}
      />

      <RoleGate allow={["Admin", "Manager"]}>
        <FormSheet
          open={editing !== null}
          title={editing === "new" ? "Record payment" : "Edit payment"}
          description="Payment details"
          onClose={closeEditor}
        >
          <form onSubmit={submit}>
            {editing === "new" && !selectedLeaseId ? (
              <div className="mb-3 field">
                <label htmlFor="payment-lease-select" className="field-label">
                  Lease
                </label>
                <select
                  id="payment-lease-select"
                  className="field-input"
                  value={formLeaseId || leases[0]?.id || 0}
                  onChange={(e) => {
                    setFormLeaseId(Number(e.target.value));
                    setFormInvoiceId(0);
                    setFormInvoicePage(1);
                  }}
                >
                  {leases.map((lease) => (
                    <option key={lease.id} value={lease.id}>
                      Lease #{lease.id} — Unit #{lease.unitId} • Tenant #{lease.tenantId}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="mb-3 rounded-md border border-line bg-surface-muted px-3 py-2 text-sm text-muted">
                Lease #{editing === "new" ? selectedLeaseId : editing?.leaseId}
              </div>
            )}
            {editing === "new" ? (
              <div className="mb-3 field">
                <label htmlFor="payment-invoice-select" className="field-label">
                  Apply to invoice (optional)
                </label>
                <select
                  id="payment-invoice-select"
                  className="field-input"
                  value={formInvoiceId}
                  onChange={(e) => setFormInvoiceId(Number(e.target.value))}
                >
                  <option value={0}>Auto-allocate (oldest open FIFO)</option>
                  {eligibleFormInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.code ?? `INV-${inv.id}`} — {chargeTypeLabel(inv.type)} (Due{" "}
                      {formatCurrency(inv.balanceDue)})
                    </option>
                  ))}
                </select>
                {(formInvoicesData?.total ?? 0) > 50 ? (
                  <div className="mt-1.5 flex items-center justify-between text-xs text-muted">
                    <span>
                      Page {formInvoicePage} of{" "}
                      {Math.max(1, Math.ceil((formInvoicesData?.total ?? 0) / 50))}
                    </span>
                    <div className="flex gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={formInvoicePage <= 1}
                        onClick={() => setFormInvoicePage((p) => Math.max(1, p - 1))}
                      >
                        Previous invoices
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={formInvoicePage * 50 >= (formInvoicesData?.total ?? 0)}
                        onClick={() => setFormInvoicePage((p) => p + 1)}
                      >
                        Next invoices
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
            <PaymentFields
              form={form}
              setForm={setForm}
              paidOn={paidOn}
              setPaidOn={setPaidOn}
              showPaidOn={editing === "new"}
            />
            {error && (
              <p role="alert" className="mt-3 text-sm text-danger">
                {error}
              </p>
            )}
            <div className="form-actions">
              <Button variant="secondary" type="button" onClick={closeEditor}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  creating ||
                  updating ||
                  (editing === "new" && !selectedLeaseId && !formLeaseId && leases.length === 0)
                }
                aria-label={editing === "new" ? "Record Payment" : "Save Payment"}
              >
                {creating || updating
                  ? "Saving..."
                  : editing === "new"
                    ? "Record Payment"
                    : "Save Changes"}
              </Button>
            </div>
          </form>
        </FormSheet>

        <FormSheet
          open={issuingInvoice}
          title="Issue charge"
          description="Create a rent or fee invoice"
          onClose={() => setIssuingInvoice(false)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setInvoiceError("");
              const targetLeaseId = invoiceForm.leaseId || selectedLeaseId || leases[0]?.id || 0;
              if (!targetLeaseId) return;
              try {
                await createInvoice({ ...invoiceForm, leaseId: targetLeaseId }).unwrap();
                dispatch(toastAdded("Charge issued", "success"));
                setIssuingInvoice(false);
              } catch (err) {
                setInvoiceError(getErrorMessage(err, "Failed to issue charge."));
              }
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 field">
                <label htmlFor="invoice-lease" className="field-label">
                  Lease
                </label>
                <select
                  id="invoice-lease"
                  className="field-input"
                  value={invoiceForm.leaseId || selectedLeaseId || leases[0]?.id || 0}
                  onChange={(e) =>
                    setInvoiceForm({ ...invoiceForm, leaseId: Number(e.target.value) })
                  }
                >
                  {leases.map((l) => (
                    <option key={l.id} value={l.id}>
                      Lease #{l.id} — Unit #{l.unitId}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="invoice-type" className="field-label">
                  Charge type
                </label>
                <select
                  id="invoice-type"
                  className="field-input"
                  value={invoiceForm.type}
                  onChange={(e) => setInvoiceForm({ ...invoiceForm, type: Number(e.target.value) })}
                >
                  {Object.entries(chargeTypeLabels)
                    .filter(([val]) => Number(val) !== 6)
                    .map(([val, name]) => (
                      <option key={val} value={Number(val)}>
                        {name}
                      </option>
                    ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="invoice-amount" className="field-label">
                  Amount (USD)
                </label>
                <input
                  id="invoice-amount"
                  type="number"
                  min={0.01}
                  step="0.01"
                  className="field-input"
                  value={invoiceForm.amount}
                  onChange={(e) =>
                    setInvoiceForm({ ...invoiceForm, amount: Number(e.target.value) })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="invoice-start" className="field-label">
                  Period start
                </label>
                <input
                  id="invoice-start"
                  type="date"
                  className="field-input"
                  value={invoiceForm.billingPeriodStart}
                  onChange={(e) =>
                    setInvoiceForm({ ...invoiceForm, billingPeriodStart: e.target.value })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="invoice-end" className="field-label">
                  Period end
                </label>
                <input
                  id="invoice-end"
                  type="date"
                  className="field-input"
                  value={invoiceForm.billingPeriodEnd}
                  onChange={(e) =>
                    setInvoiceForm({ ...invoiceForm, billingPeriodEnd: e.target.value })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="invoice-due" className="field-label">
                  Due date
                </label>
                <input
                  id="invoice-due"
                  type="date"
                  className="field-input"
                  value={invoiceForm.dueDate}
                  onChange={(e) => setInvoiceForm({ ...invoiceForm, dueDate: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="invoice-desc" className="field-label">
                  Description (optional)
                </label>
                <input
                  id="invoice-desc"
                  className="field-input"
                  value={invoiceForm.description}
                  onChange={(e) => setInvoiceForm({ ...invoiceForm, description: e.target.value })}
                />
              </div>
            </div>
            {invoiceError ? (
              <p role="alert" className="mt-3 text-sm text-danger">
                {invoiceError}
              </p>
            ) : null}
            <div className="form-actions">
              <Button variant="secondary" type="button" onClick={() => setIssuingInvoice(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={creatingInvoice}>
                {creatingInvoice ? "Issuing..." : "Create Charge"}
              </Button>
            </div>
          </form>
        </FormSheet>
      </RoleGate>
    </div>
  );
}
