import { useState } from "react";
import { Link } from "react-router-dom";
import {
  useListPaymentsForLeaseQuery,
  useGetPaymentQuery,
  useTotalPaidForLeaseQuery,
  useCreatePaymentMutation,
  useUpdatePaymentMutation,
  useDeletePaymentMutation,
} from "../services/endpoints/paymentsApi";
import type { Payment, PaymentUpdate } from "../services/endpoints/paymentsApi";
import { useGetLeaseQuery, useListLeasesQuery } from "../services/endpoints/leasesApi";
import { useGetTenantQuery, useListTenantsQuery } from "../services/endpoints/tenantsApi";
import { useGetUnitQuery, useListUnitsQuery } from "../services/endpoints/unitsApi";
import { useGetPropertyQuery, useListPropertiesQuery } from "../services/endpoints/propertiesApi";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { toastAdded } from "../features/toasts/toastSlice";
import Button from "../components/ui/Button";
import BulkActionBar from "../components/ui/BulkActionBar";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import DataTable, { type DataTableColumn } from "../components/ui/DataTable";
import FilterBar from "../components/ui/FilterBar";
import FormSheet from "../components/ui/FormSheet";
import PageToolbar from "../components/ui/PageToolbar";
import PaymentReceiptModal from "../components/payments/PaymentReceiptModal";
import PaginationControls from "./PaginationControls";
import RoleGate from "../features/auth/RoleGate";
import { formatCurrency } from "../lib/currency";
import { getErrorMessage } from "../lib/errors";
import { runBulkDelete } from "../lib/bulk";
import { paymentMethodLabel, paymentMethodLabels } from "../lib/labels";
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

type PaymentFilters = { leaseId?: number };
const defaultFilters: PaymentFilters = { leaseId: 0 };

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
  const [paidOn, setPaidOn] = useState(todayInputValue);
  const [error, setError] = useState("");

  const { data: leasesData, isLoading: leasesLoading } = useListLeasesQuery({ pageSize: 200 });
  const { data: tenantsData, isLoading: tenantsLoading } = useListTenantsQuery({ pageSize: 200 });
  const { data: unitsData, isLoading: unitsLoading } = useListUnitsQuery({ pageSize: 200 });
  const { data: propertiesData, isLoading: propertiesLoading } = useListPropertiesQuery({
    pageSize: 200,
  });
  const leases = leasesData?.items ?? [];
  const tenants = tenantsData?.items ?? [];
  const units = unitsData?.items ?? [];
  const properties = propertiesData?.items ?? [];
  const selectedLeaseId = filters.leaseId || leases[0]?.id || 0;
  const { data, isLoading, isError, refetch } = useListPaymentsForLeaseQuery(
    { ...listParams, leaseId: selectedLeaseId },
    { skip: !selectedLeaseId },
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

  const clearAll = () => {
    clearFilters({ filters: { leaseId: selectedLeaseId } });
  };

  const openCreate = () => {
    setForm(emptyForm);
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

  const listReceiptLease = receiptPayment
    ? leases.find((item) => item.id === receiptPayment.leaseId)
    : undefined;
  const receiptLeaseQuery = useGetLeaseQuery(receiptPayment?.leaseId ?? 0, {
    skip: !receiptPayment || Boolean(listReceiptLease),
  });
  const receiptLease = listReceiptLease ?? receiptLeaseQuery.data;

  const listReceiptUnit = receiptLease
    ? units.find((item) => item.id === receiptLease.unitId)
    : undefined;
  const receiptUnitQuery = useGetUnitQuery(receiptLease?.unitId ?? 0, {
    skip: !receiptPayment || !receiptLease || Boolean(listReceiptUnit),
  });
  const receiptUnit = listReceiptUnit ?? receiptUnitQuery.data;

  const listReceiptProperty = receiptUnit
    ? properties.find((item) => item.id === receiptUnit.propertyId)
    : undefined;
  const receiptPropertyQuery = useGetPropertyQuery(receiptUnit?.propertyId ?? 0, {
    skip: !receiptPayment || !receiptUnit || Boolean(listReceiptProperty),
  });
  const receiptProperty = listReceiptProperty ?? receiptPropertyQuery.data;

  const listReceiptTenant = receiptLease
    ? tenants.find((item) => item.id === receiptLease.tenantId)
    : undefined;
  const receiptTenantQuery = useGetTenantQuery(receiptLease?.tenantId ?? 0, {
    skip: !receiptPayment || !receiptLease || Boolean(listReceiptTenant),
  });
  const receiptTenant = listReceiptTenant ?? receiptTenantQuery.data;

  const isLoadingReceiptDetails = Boolean(
    receiptPayment &&
    ((!listReceiptLease &&
      (leasesLoading || receiptLeaseQuery.isLoading || receiptLeaseQuery.isFetching)) ||
      (!listReceiptUnit &&
        receiptLease &&
        (unitsLoading || receiptUnitQuery.isLoading || receiptUnitQuery.isFetching)) ||
      (!listReceiptProperty &&
        receiptUnit &&
        (propertiesLoading || receiptPropertyQuery.isLoading || receiptPropertyQuery.isFetching)) ||
      (!listReceiptTenant &&
        receiptLease &&
        (tenantsLoading || receiptTenantQuery.isLoading || receiptTenantQuery.isFetching))),
  );

  const receipt = receiptPayment
    ? {
        payment: receiptPayment,
        tenantName: receiptTenant ? `${receiptTenant.firstName} ${receiptTenant.lastName}` : null,
        tenantEmail: receiptTenant?.email ?? null,
        propertyName:
          receiptProperty?.name ?? (receiptUnit ? `Property #${receiptUnit.propertyId}` : null),
        unitNumber: receiptUnit?.unitNumber ?? null,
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
    if (!selectedLeaseId) return;
    setError("");
    try {
      if (editing === "new") {
        const paidOnUtc =
          paidOn && paidOn !== todayInputValue() ? `${paidOn}T00:00:00Z` : undefined;
        await createPayment({
          leaseId: selectedLeaseId,
          ...form,
          paidOnUtc,
        }).unwrap();
        dispatch(toastAdded("Payment recorded", "success"));
      } else if (editing) {
        await updatePayment({ id: editing.id, leaseId: selectedLeaseId, body: form }).unwrap();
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
        await deletePayment({ id: target.id, leaseId: selectedLeaseId }).unwrap();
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
    void downloadCsv("payments", { ...listParams, leaseId: selectedLeaseId }, "payments").catch(
      (err) => {
        dispatch(toastAdded(getErrorMessage(err, "Failed to export payments CSV."), "error"));
      },
    );
  };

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
        const unit = lease ? units.find((item) => item.id === lease.unitId) : undefined;
        const property = unit ? properties.find((item) => item.id === unit.propertyId) : undefined;
        const tenant = lease ? tenants.find((item) => item.id === lease.tenantId) : undefined;
        return (
          <div className="min-w-0">
            <p className="font-medium text-ink">Payment #{payment.id}</p>
            <p className="text-xs text-muted">{paymentMethodLabel(payment.method)}</p>
            {lease ? (
              <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted">
                {unit ? (
                  <Link
                    to={`/properties/${unit.propertyId}`}
                    className="rounded-sm text-brand hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                  >
                    {property ? property.name : `Property #${unit.propertyId}`} · Unit #{unit.id}
                  </Link>
                ) : null}
                <Link
                  to={`/tenants/${lease.tenantId}`}
                  className="rounded-sm text-brand hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                >
                  {tenant ? `${tenant.firstName} ${tenant.lastName}` : `Tenant #${lease.tenantId}`}
                </Link>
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

      <FilterBar
        searchValue={search}
        onSearchChange={(value) => applyFilters({ search: value })}
        searchPlaceholder="Reference or notes"
        onClearAll={clearAll}
      />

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
            applyFilters({
              filters: { leaseId: Number(event.target.value) },
            });
          }}
        >
          {leases.map((lease) => (
            <option key={lease.id} value={lease.id}>
              Lease #{lease.id} — Unit #{lease.unitId} • Tenant #{lease.tenantId}
            </option>
          ))}
        </select>
        <h2 className="text-sm font-semibold text-ink-soft">
          Payments for Lease #{selectedLeaseId}
        </h2>
        <span className="text-sm text-muted sm:ml-auto">
          Total paid: {formatCurrency(total ?? 0)}
        </span>
      </section>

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
        emptyActionLabel={canManage && selectedLeaseId ? "Record your first payment" : undefined}
        onEmptyAction={canManage && selectedLeaseId ? openCreate : undefined}
      />

      <PaginationControls
        page={page}
        pageSize={pageSize}
        total={data?.total ?? 0}
        onPageChange={setPage}
      />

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
        isLoadingDetails={isLoadingReceiptDetails}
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
            <div className="mb-3 rounded-md border border-line bg-surface-muted px-3 py-2 text-sm text-muted">
              Lease #{selectedLeaseId}
            </div>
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
                disabled={creating || updating || !selectedLeaseId}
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
      </RoleGate>
    </div>
  );
}
