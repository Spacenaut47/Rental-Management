import { useState } from "react";
import {
  useListPaymentsForLeaseQuery,
  useGetPaymentQuery,
  useTotalPaidForLeaseQuery,
  useCreatePaymentMutation,
  useUpdatePaymentMutation,
  useDeletePaymentMutation,
} from "../services/endpoints/paymentsApi";
import type { Payment, PaymentUpdate } from "../services/endpoints/paymentsApi";
import { useListLeasesQuery } from "../services/endpoints/leasesApi";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { toastAdded } from "../features/toasts/toastSlice";
import Button from "../components/ui/Button";
import BulkActionBar from "../components/ui/BulkActionBar";
import RowEditButton from "../components/ui/RowEditButton";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import Modal from "../components/ui/Modal";
import PageToolbar from "../components/ui/PageToolbar";
import PaginationControls from "./PaginationControls";
import SortFields, { type SortValue } from "../components/ui/SortFields";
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

const sortOptions = [
  { value: "paidOnUtc", label: "Payment date" },
  { value: "amount", label: "Amount" },
  { value: "id", label: "Created" },
] as const;

const defaultSort: SortValue = { sortBy: "paidOnUtc", sortDir: "desc" };
const pageSize = 20;

type PaymentFilters = { leaseId?: number };
const defaultFilters: PaymentFilters = { leaseId: 0 };

type PaymentDraft = { leaseId: number; search: string; sortBy: string; sortDir: "asc" | "desc" };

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
  const [draft, setDraft] = useState<PaymentDraft>({
    leaseId: filters.leaseId || 0,
    search,
    sortBy,
    sortDir,
  });
  const [filterOpen, setFilterOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<
    { kind: "single"; id: number } | { kind: "bulk"; ids: number[] } | null
  >(null);
  const [editing, setEditing] = useState<Payment | "new" | null>(null);
  const [form, setForm] = useState<PaymentUpdate>(emptyForm);
  const [paidOn, setPaidOn] = useState(todayInputValue);
  const [error, setError] = useState("");

  const { data: leasesData } = useListLeasesQuery({ pageSize: 200 });
  const leases = leasesData?.items ?? [];
  const selectedLeaseId = filters.leaseId || leases[0]?.id || 0;
  const { data, isLoading, isError } = useListPaymentsForLeaseQuery(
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

  const updateDraft = (patch: Partial<PaymentDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));

  const openFilter = () => {
    setDraft({ leaseId: selectedLeaseId, search, sortBy, sortDir });
    setFilterOpen(true);
  };

  const applyFilter = () => {
    if (draft.leaseId !== filters.leaseId) clear();
    applyFilters({
      filters: { leaseId: draft.leaseId },
      search: draft.search.trim(),
      sortBy: draft.sortBy,
      sortDir: draft.sortDir,
    });
    setFilterOpen(false);
  };

  const clearFilter = () => {
    setDraft({ leaseId: selectedLeaseId, search: "", ...defaultSort });
    clearFilters({ filters: { leaseId: selectedLeaseId } });
    setFilterOpen(false);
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

  useDeepLinkEditor(editId, deepLinkPayment, openEdit, (payment) => {
    applyFilters({ filters: { leaseId: payment.leaseId } });
  });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedLeaseId) return;
    setError("");
    try {
      if (editing === "new") {
        await createPayment({
          leaseId: selectedLeaseId,
          ...form,
          paidOnUtc: paidOn ? `${paidOn}T00:00:00Z` : undefined,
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

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <PageToolbar
        title="Payments"
        filterLabel="Filter payments"
        onFilter={openFilter}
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

      <div className="panel">
        <div className="panel-title flex-wrap">
          <div className="flex flex-wrap items-center gap-2">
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
            <h2>Payments for Lease #{selectedLeaseId}</h2>
          </div>
          <span aria-hidden="true" className="sort-hint text-muted">
            {sortBy === "paidOnUtc" && sortDir === "desc" ? "Newest first" : "Custom order"}
          </span>
        </div>
        <div className="border-b border-line px-5 py-3 text-sm text-muted">
          Total paid: {formatCurrency(total ?? 0)}
        </div>
        {isLoading ? (
          <p className="state-loading">Loading…</p>
        ) : isError ? (
          <p className="state-error">Failed to load payments.</p>
        ) : (
          <ul className="list">
            {payments.map((payment) => {
              const rowContent = (
                <>
                  <span className="row-title block">
                    Payment #{payment.id} — {formatCurrency(payment.amount)} •{" "}
                    {paymentMethodLabel(payment.method)}
                  </span>
                  <span className="row-meta block">
                    {new Date(payment.paidOnUtc).toLocaleString()}{" "}
                    {payment.reference ? `• ${payment.reference}` : ""}{" "}
                    {payment.notes ? `• ${payment.notes}` : ""}
                  </span>
                </>
              );

              return (
                <li key={payment.id} className="list-row">
                  {canDelete ? (
                    <input
                      type="checkbox"
                      aria-label={`Select payment ${payment.id}`}
                      checked={selected.has(payment.id)}
                      onChange={() => toggle(payment.id)}
                      className="shrink-0"
                    />
                  ) : null}
                  {canManage ? (
                    <RowEditButton
                      label={`Edit payment ${payment.id}`}
                      onClick={() => openEdit(payment)}
                    >
                      {rowContent}
                    </RowEditButton>
                  ) : (
                    <div className="list-row-content">{rowContent}</div>
                  )}
                  <RoleGate allow={["Admin"]}>
                    <button
                      aria-label={`Delete payment ${payment.id}`}
                      onClick={() => setPendingDelete({ kind: "single", id: payment.id })}
                      className="row-action"
                    >
                      Delete
                    </button>
                  </RoleGate>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <PaginationControls
        page={page}
        pageSize={pageSize}
        total={data?.total ?? 0}
        onPageChange={setPage}
      />

      <Modal open={filterOpen} title="Filter payments" onClose={() => setFilterOpen(false)}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            applyFilter();
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 field">
              <label htmlFor="payments-leaseId" className="field-label">
                Lease
              </label>
              <select
                id="payments-leaseId"
                className="field-input"
                value={draft.leaseId || leases[0]?.id || 0}
                onChange={(event) => updateDraft({ leaseId: Number(event.target.value) })}
              >
                {leases.map((lease) => (
                  <option key={lease.id} value={lease.id}>
                    Lease #{lease.id} — Unit #{lease.unitId} • Tenant #{lease.tenantId}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2 field">
              <label htmlFor="payment-filter-search" className="field-label">
                Reference or notes
              </label>
              <input
                id="payment-filter-search"
                className="field-input"
                placeholder="e.g., CARD-TEST"
                value={draft.search}
                onChange={(event) => updateDraft({ search: event.target.value })}
              />
            </div>
          </div>
          <div className="mt-3">
            <SortFields
              options={sortOptions}
              value={{ sortBy: draft.sortBy, sortDir: draft.sortDir }}
              onChange={(value) => updateDraft(value)}
            />
          </div>
          <div className="form-actions">
            <Button variant="secondary" type="button" onClick={clearFilter}>
              Clear
            </Button>
            <Button type="submit" aria-label="Load payments">
              Apply
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`Delete ${pendingLabel}`}
        message={`${pendingCount} ${pendingLabel} will be permanently removed. This action cannot be undone.`}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <RoleGate allow={["Admin", "Manager"]}>
        <Modal
          open={editing !== null}
          title={editing === "new" ? "Record payment" : "Edit payment"}
          onClose={closeEditor}
        >
          <form onSubmit={submit}>
            <div className="border-b border-line px-5 py-3 text-sm text-muted">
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
        </Modal>
      </RoleGate>
    </div>
  );
}
