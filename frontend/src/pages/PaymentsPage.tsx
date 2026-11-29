import { useState } from "react";
import {
  useListPaymentsForLeaseQuery,
  useTotalPaidForLeaseQuery,
  useCreatePaymentMutation,
  useUpdatePaymentMutation,
  useDeletePaymentMutation,
} from "../services/endpoints/paymentsApi";
import type { Payment, PaymentUpdate } from "../services/endpoints/paymentsApi";
import { useListLeasesQuery } from "../services/endpoints/leasesApi";
import { useAppDispatch } from "../app/hooks";
import { toastAdded } from "../features/toasts/toastSlice";
import Button from "../components/ui/Button";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import Modal from "../components/ui/Modal";
import PageToolbar from "../components/ui/PageToolbar";
import Pagination from "../components/ui/Pagination";
import SortFields, { type SortValue } from "../components/ui/SortFields";
import RoleGate from "../features/auth/RoleGate";
import { getErrorMessage } from "../lib/errors";
import { useDismissedIds } from "../hooks/useDismissedIds";

const methods = ["Cash", "Card", "Bank Transfer", "Cheque", "Online Gateway"];

function methodName(method: number) {
  return methods[method - 1] ?? "Unknown";
}

const emptyForm: PaymentUpdate = { amount: 1200, method: 3, reference: "", notes: "" };

const sortOptions = [
  { value: "paidOnUtc", label: "Payment date" },
  { value: "amount", label: "Amount" },
  { value: "id", label: "Created" },
] as const;

const defaultSort: SortValue = { sortBy: "paidOnUtc", sortDir: "desc" };
const pageSize = 20;

type PaymentFilters = {
  leaseId: number;
  search: string;
  sortBy: string;
  sortDir: "asc" | "desc";
};

const defaultFilters: PaymentFilters = { leaseId: 0, search: "", ...defaultSort };

function PaymentFields({
  form,
  setForm,
}: {
  form: PaymentUpdate;
  setForm: (next: PaymentUpdate) => void;
}) {
  const update = <K extends keyof PaymentUpdate>(key: K, value: PaymentUpdate[K]) =>
    setForm({ ...form, [key]: value });

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="field">
        <label htmlFor="payment-amount" className="field-label">Amount (₹)</label>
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
      <div className="field">
        <label htmlFor="payment-method" className="field-label">Method</label>
        <select
          id="payment-method"
          className="field-input"
          value={form.method}
          onChange={(e) => update("method", Number(e.target.value))}
        >
          {methods.map((name, index) => (
            <option key={name} value={index + 1}>{name}</option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="payment-ref" className="field-label">Reference (optional)</label>
        <input
          id="payment-ref"
          className="field-input"
          placeholder="e.g., NEFT-9485"
          value={form.reference ?? ""}
          onChange={(e) => update("reference", e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="payment-notes" className="field-label">Notes (optional)</label>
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
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<PaymentFilters>(defaultFilters);
  const [draft, setDraft] = useState<PaymentFilters>(defaultFilters);
  const [filterOpen, setFilterOpen] = useState(false);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [editing, setEditing] = useState<Payment | "new" | null>(null);
  const [form, setForm] = useState<PaymentUpdate>(emptyForm);
  const [error, setError] = useState("");

  const { data: leasesData } = useListLeasesQuery({ pageSize: 200 });
  const leases = leasesData?.items ?? [];
  const selectedLeaseId = filters.leaseId || leases[0]?.id || 0;
  const { data, isLoading, isError } = useListPaymentsForLeaseQuery(
    {
      leaseId: selectedLeaseId,
      page,
      pageSize,
      search: filters.search || undefined,
      sortBy: filters.sortBy,
      sortDir: filters.sortDir,
    },
    { skip: !selectedLeaseId }
  );
  const { data: total } = useTotalPaidForLeaseQuery(selectedLeaseId, {
    skip: !selectedLeaseId,
  });
  const [createPayment, { isLoading: creating }] = useCreatePaymentMutation();
  const [updatePayment, { isLoading: updating }] = useUpdatePaymentMutation();
  const [deletePayment] = useDeletePaymentMutation();
  const { dismiss, isDismissed } = useDismissedIds();

  const payments = (data?.items ?? []).filter((payment) => !isDismissed(payment.id));

  const updateDraft = (patch: Partial<PaymentFilters>) => setDraft((current) => ({ ...current, ...patch }));

  const openFilter = () => {
    setDraft({ ...filters, leaseId: selectedLeaseId });
    setFilterOpen(true);
  };

  const applyFilter = () => {
    setFilters({ ...draft, search: draft.search.trim() });
    setPage(1);
    setFilterOpen(false);
  };

  const clearFilter = () => {
    setDraft({ ...defaultFilters, leaseId: selectedLeaseId });
    setFilters({ ...defaultFilters, leaseId: selectedLeaseId });
    setPage(1);
    setFilterOpen(false);
  };

  const openCreate = () => {
    setForm(emptyForm);
    setError("");
    setEditing("new");
  };

  const openEdit = (payment: Payment) => {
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
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedLeaseId) return;
    setError("");
    try {
      if (editing === "new") {
        await createPayment({ leaseId: selectedLeaseId, ...form }).unwrap();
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
    const id = confirmId;
    setConfirmId(null);
    if (id === null) return;
    try {
      await deletePayment({ id, leaseId: selectedLeaseId }).unwrap();
      dismiss(id);
      dispatch(toastAdded("Payment deleted", "success"));
    } catch (err) {
      dispatch(toastAdded(getErrorMessage(err, "Failed to delete payment."), "error"));
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <PageToolbar
        title="Payments"
        filterLabel="Filter payments"
        onFilter={openFilter}
        addLabel="Payment"
        onAdd={openCreate}
      />

      <div className="panel">
        <h2 className="panel-title">
          <span>Payments for Lease #{selectedLeaseId}</span>
          <span aria-hidden="true" className="sort-hint">
            {filters.sortBy === "paidOnUtc" && filters.sortDir === "desc" ? "Newest first" : "Custom order"}
          </span>
        </h2>
        <div className="border-b border-line px-5 py-3 text-sm text-slate-500">Total paid: ₹{total ?? 0}</div>
        {isLoading ? (
          <p className="state-loading">Loading…</p>
        ) : isError ? (
          <p className="state-error">Failed to load payments.</p>
        ) : (
          <ul className="list">
            {payments.map((payment) => (
              <li key={payment.id} className="list-row">
                <button
                  type="button"
                  aria-label={`Edit payment ${payment.id}`}
                  onClick={() => openEdit(payment)}
                  className="list-row-start"
                >
                  <div className="row-title">
                    Payment #{payment.id} — ₹{payment.amount} • {methodName(payment.method)}
                  </div>
                  <div className="row-meta">
                    {new Date(payment.paidOnUtc).toLocaleString()} {payment.reference ? `• ${payment.reference}` : ""} {payment.notes ? `• ${payment.notes}` : ""}
                  </div>
                </button>
                <RoleGate allow={["Admin"]}>
                  <button
                    aria-label={`Delete payment ${payment.id}`}
                    onClick={() => setConfirmId(payment.id)}
                    className="row-action"
                  >
                    Delete
                  </button>
                </RoleGate>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Pagination page={data?.page ?? page} pageSize={data?.pageSize ?? pageSize} total={data?.total ?? 0} onPageChange={setPage} />

      <Modal open={filterOpen} title="Filter payments" onClose={() => setFilterOpen(false)}>
        <form onSubmit={(event) => { event.preventDefault(); applyFilter(); }}>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 field">
              <label htmlFor="payments-leaseId" className="field-label">Lease</label>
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
              <label htmlFor="payment-filter-search" className="field-label">Reference or notes</label>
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
            <Button variant="secondary" type="button" onClick={clearFilter}>Clear</Button>
            <Button type="submit" aria-label="Load payments">Apply</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmId !== null}
        title="Delete payment"
        message="This payment will be permanently removed. This action cannot be undone."
        onConfirm={confirmDelete}
        onCancel={() => setConfirmId(null)}
      />

      <RoleGate allow={["Admin", "Manager"]}>
        <Modal
          open={editing !== null}
          title={editing === "new" ? "Record payment" : "Edit payment"}
          onClose={closeEditor}
        >
          <form onSubmit={submit}>
            <div className="border-b border-line px-5 py-3 text-sm text-slate-500">Lease #{selectedLeaseId}</div>
            <PaymentFields form={form} setForm={setForm} />
            {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
            <div className="form-actions">
              <Button variant="secondary" type="button" onClick={closeEditor}>Cancel</Button>
              <Button
                type="submit"
                disabled={creating || updating || !selectedLeaseId}
                aria-label={editing === "new" ? "Record Payment" : "Save Payment"}
              >
                {creating || updating ? "Saving..." : editing === "new" ? "Record Payment" : "Save Changes"}
              </Button>
            </div>
          </form>
        </Modal>
      </RoleGate>
    </div>
  );
}
