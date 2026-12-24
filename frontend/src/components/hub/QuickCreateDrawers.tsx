import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAppDispatch } from "../../app/hooks";
import { toastAdded } from "../../features/toasts/toastSlice";
import { formatCurrency } from "../../lib/currency";
import { entityCode } from "../../lib/entityCodes";
import { getErrorMessage } from "../../lib/errors";
import { newIdempotencyKey } from "../../lib/idempotency";
import { chargeTypeLabel, chargeTypeLabels, paymentMethodLabels } from "../../lib/labels";
import {
  useCreateInvoiceMutation,
  useListInvoicesQuery,
} from "../../services/endpoints/invoicesApi";
import {
  useCreateLeaseMutation,
  type Lease,
  type LeaseCreate,
} from "../../services/endpoints/leasesApi";
import { useCreatePaymentMutation } from "../../services/endpoints/paymentsApi";
import { useGetTenantQuery, useListTenantsQuery } from "../../services/endpoints/tenantsApi";
import { useGetUnitQuery, useListUnitsQuery } from "../../services/endpoints/unitsApi";
import { buildLeaseBody, createEmptyLeaseForm } from "../leases/leaseForm";
import { LeaseFields } from "../leases/LeaseFields";
import Button from "../ui/Button";
import FormSheet from "../ui/FormSheet";

function todayInputValue(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function firstDayOfNextMonthInputValue(): string {
  const now = new Date();
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const local = new Date(nextMonth.getTime() - nextMonth.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function useIsMounted() {
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  return mountedRef;
}

function leaseLabel(lease: Lease): string {
  const code = lease.code ?? entityCode("Lease", lease.id);
  return lease.unitNumber
    ? `${code} — Unit ${lease.unitNumber}`
    : `${code} — Unit #${lease.unitId}`;
}

function LeaseField({
  id,
  leases,
  value,
  selectedLease,
  lockLease,
  onChange,
}: {
  id: string;
  leases: Lease[];
  value: number;
  selectedLease: Lease | undefined;
  lockLease?: boolean;
  onChange: (nextLeaseId: number) => void;
}) {
  return (
    <div className="col-span-2 field">
      <label htmlFor={id} className="field-label">
        Lease
      </label>
      {lockLease && selectedLease ? (
        <p
          id={id}
          className="rounded-md border border-line bg-surface-muted px-3 py-2 text-sm font-medium text-ink"
        >
          {leaseLabel(selectedLease)}
        </p>
      ) : (
        <select
          id={id}
          className="field-input"
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
        >
          {leases.map((lease) => (
            <option key={lease.id} value={lease.id}>
              {leaseLabel(lease)}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

export type RecordPaymentDrawerProps = {
  open: boolean;
  onClose: () => void;
  leases: Lease[];
  defaultLeaseId: number;
  lockLease?: boolean;
};

function RecordPaymentForm({
  onClose,
  leases,
  defaultLeaseId,
  lockLease,
}: Omit<RecordPaymentDrawerProps, "open">) {
  const dispatch = useAppDispatch();
  const mountedRef = useIsMounted();
  const initialLease = leases.find((l) => l.id === defaultLeaseId) ?? leases[0];
  const [leaseId, setLeaseId] = useState<number>(initialLease?.id ?? defaultLeaseId ?? 0);
  const [invoiceId, setInvoiceId] = useState<number>(0);
  const [amount, setAmount] = useState<number>(initialLease?.monthlyRent ?? 1200);
  const [method, setMethod] = useState<number>(3);
  const [paidOn, setPaidOn] = useState<string>(todayInputValue);
  const [reference, setReference] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [idempotencyKey] = useState<string>(newIdempotencyKey);
  const [error, setError] = useState<string>("");

  const effectiveLeaseId = leaseId || initialLease?.id || 0;
  const selectedLease = leases.find((l) => l.id === effectiveLeaseId) ?? initialLease;

  const { data: invoicesData } = useListInvoicesQuery(
    { leaseId: effectiveLeaseId, openOnly: true, pageSize: 50 },
    { skip: !effectiveLeaseId },
  );
  const eligibleInvoices = (invoicesData?.items ?? []).filter(
    (inv) => inv.status !== 4 && inv.balanceDue > 0,
  );
  const [createPayment, { isLoading }] = useCreatePaymentMutation();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!effectiveLeaseId) {
      setError("Select a lease before recording a payment.");
      return;
    }
    setError("");
    const eligibleIds = new Set(eligibleInvoices.map((inv) => inv.id));
    const paidOnUtc = paidOn && paidOn !== todayInputValue() ? `${paidOn}T00:00:00Z` : undefined;
    try {
      await createPayment({
        leaseId: effectiveLeaseId,
        invoiceId: invoiceId > 0 && eligibleIds.has(invoiceId) ? invoiceId : undefined,
        idempotencyKey,
        amount,
        method,
        paidOnUtc,
        reference: reference || undefined,
        notes: notes || undefined,
      }).unwrap();
      dispatch(toastAdded("Payment recorded", "success"));
      if (mountedRef.current) onClose();
    } catch (err) {
      if (mountedRef.current) {
        setError(getErrorMessage(err, "Failed to record payment."));
      }
    }
  };

  return (
    <form onSubmit={submit}>
      <div className="grid grid-cols-2 gap-3">
        <LeaseField
          id="quick-payment-lease"
          leases={leases}
          value={effectiveLeaseId}
          selectedLease={selectedLease}
          lockLease={lockLease}
          onChange={(nextId) => {
            const nextLease = leases.find((l) => l.id === nextId);
            setLeaseId(nextId);
            setInvoiceId(0);
            if (nextLease) setAmount(nextLease.monthlyRent);
          }}
        />

        <div className="col-span-2 field">
          <label htmlFor="quick-payment-invoice" className="field-label">
            Apply to invoice (optional)
          </label>
          <select
            id="quick-payment-invoice"
            className="field-input"
            value={invoiceId}
            onChange={(e) => {
              const nextInvId = Number(e.target.value);
              setInvoiceId(nextInvId);
              const inv = eligibleInvoices.find((item) => item.id === nextInvId);
              if (inv) setAmount(inv.balanceDue);
            }}
          >
            <option value={0}>Auto-allocate to oldest open charges</option>
            {eligibleInvoices.map((inv) => (
              <option key={inv.id} value={inv.id}>
                {inv.code ?? `INV-${inv.id}`} — {chargeTypeLabel(inv.type)} (Due{" "}
                {formatCurrency(inv.balanceDue)})
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="quick-payment-amount" className="field-label">
            Amount (USD)
          </label>
          <input
            id="quick-payment-amount"
            className="field-input"
            type="number"
            min={0.01}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value))}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="quick-payment-method" className="field-label">
            Method
          </label>
          <select
            id="quick-payment-method"
            className="field-input"
            value={method}
            onChange={(e) => setMethod(Number(e.target.value))}
          >
            {Object.entries(paymentMethodLabels).map(([value, label]) => (
              <option key={value} value={Number(value)}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="quick-payment-paid-on" className="field-label">
            Paid on
          </label>
          <input
            id="quick-payment-paid-on"
            className="field-input"
            type="date"
            value={paidOn}
            onChange={(e) => setPaidOn(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="quick-payment-reference" className="field-label">
            Reference (optional)
          </label>
          <input
            id="quick-payment-reference"
            className="field-input"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
          />
        </div>

        <div className="col-span-2 field">
          <label htmlFor="quick-payment-notes" className="field-label">
            Notes (optional)
          </label>
          <textarea
            id="quick-payment-notes"
            className="field-input"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div className="form-actions">
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={isLoading}>
          {isLoading ? "Recording..." : "Save Payment"}
        </Button>
      </div>
    </form>
  );
}

export function RecordPaymentDrawer({
  open,
  onClose,
  leases,
  defaultLeaseId,
  lockLease = false,
}: RecordPaymentDrawerProps) {
  return (
    <FormSheet
      open={open}
      title="Record payment"
      description="Log a payment received for this lease."
      onClose={onClose}
    >
      {open ? (
        <RecordPaymentForm
          onClose={onClose}
          leases={leases}
          defaultLeaseId={defaultLeaseId}
          lockLease={lockLease}
        />
      ) : null}
    </FormSheet>
  );
}

export type AddChargeDrawerProps = {
  open: boolean;
  onClose: () => void;
  leases: Lease[];
  defaultLeaseId: number;
  lockLease?: boolean;
};

function AddChargeForm({
  onClose,
  leases,
  defaultLeaseId,
  lockLease,
}: Omit<AddChargeDrawerProps, "open">) {
  const dispatch = useAppDispatch();
  const mountedRef = useIsMounted();
  const initialLease = leases.find((l) => l.id === defaultLeaseId) ?? leases[0];
  const today = todayInputValue();
  const [leaseId, setLeaseId] = useState<number>(initialLease?.id ?? defaultLeaseId ?? 0);
  const [type, setType] = useState<number>(1);
  const [amount, setAmount] = useState<number>(initialLease?.monthlyRent ?? 1200);
  const [billingPeriodStart, setBillingPeriodStart] = useState<string>(today.slice(0, 8) + "01");
  const [billingPeriodEnd, setBillingPeriodEnd] = useState<string>(firstDayOfNextMonthInputValue);
  const [dueDate, setDueDate] = useState<string>(today);
  const [description, setDescription] = useState<string>("");
  const [error, setError] = useState<string>("");

  const effectiveLeaseId = leaseId || initialLease?.id || 0;
  const selectedLease = leases.find((l) => l.id === effectiveLeaseId) ?? initialLease;
  const [createInvoice, { isLoading }] = useCreateInvoiceMutation();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!effectiveLeaseId) {
      setError("Select a lease before issuing a charge.");
      return;
    }
    setError("");
    try {
      await createInvoice({
        leaseId: effectiveLeaseId,
        type,
        amount,
        billingPeriodStart,
        billingPeriodEnd,
        dueDate,
        description: description || undefined,
      }).unwrap();
      dispatch(toastAdded("Charge issued", "success"));
      if (mountedRef.current) onClose();
    } catch (err) {
      if (mountedRef.current) {
        setError(getErrorMessage(err, "Failed to issue charge."));
      }
    }
  };

  return (
    <form onSubmit={submit}>
      <div className="grid grid-cols-2 gap-3">
        <LeaseField
          id="quick-charge-lease"
          leases={leases}
          value={effectiveLeaseId}
          selectedLease={selectedLease}
          lockLease={lockLease}
          onChange={(nextId) => {
            const nextLease = leases.find((l) => l.id === nextId);
            setLeaseId(nextId);
            if (nextLease) setAmount(nextLease.monthlyRent);
          }}
        />

        <div className="field">
          <label htmlFor="quick-charge-type" className="field-label">
            Charge type
          </label>
          <select
            id="quick-charge-type"
            className="field-input"
            value={type}
            onChange={(e) => setType(Number(e.target.value))}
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
          <label htmlFor="quick-charge-amount" className="field-label">
            Amount (USD)
          </label>
          <input
            id="quick-charge-amount"
            type="number"
            min={0.01}
            step="0.01"
            className="field-input"
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value))}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="quick-charge-start" className="field-label">
            Period start
          </label>
          <input
            id="quick-charge-start"
            type="date"
            className="field-input"
            value={billingPeriodStart}
            onChange={(e) => setBillingPeriodStart(e.target.value)}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="quick-charge-end" className="field-label">
            Period end
          </label>
          <input
            id="quick-charge-end"
            type="date"
            className="field-input"
            value={billingPeriodEnd}
            onChange={(e) => setBillingPeriodEnd(e.target.value)}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="quick-charge-due" className="field-label">
            Due date
          </label>
          <input
            id="quick-charge-due"
            type="date"
            className="field-input"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="quick-charge-desc" className="field-label">
            Description (optional)
          </label>
          <input
            id="quick-charge-desc"
            className="field-input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div className="form-actions">
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={isLoading}>
          {isLoading ? "Issuing..." : "Create Charge"}
        </Button>
      </div>
    </form>
  );
}

export function AddChargeDrawer({
  open,
  onClose,
  leases,
  defaultLeaseId,
  lockLease = false,
}: AddChargeDrawerProps) {
  return (
    <FormSheet
      open={open}
      title="Issue charge"
      description="Create a rent or fee invoice"
      onClose={onClose}
    >
      {open ? (
        <AddChargeForm
          onClose={onClose}
          leases={leases}
          defaultLeaseId={defaultLeaseId}
          lockLease={lockLease}
        />
      ) : null}
    </FormSheet>
  );
}

export type NewLeaseDrawerProps = {
  open: boolean;
  onClose: () => void;
  defaultPropertyId?: number;
  defaultUnitId?: number;
  defaultTenantId?: number;
};

function NewLeaseForm({
  onClose,
  defaultPropertyId,
  defaultUnitId,
  defaultTenantId,
}: Omit<NewLeaseDrawerProps, "open">) {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const mountedRef = useIsMounted();

  const { data: unitsData } = useListUnitsQuery(
    defaultPropertyId ? { propertyId: defaultPropertyId, pageSize: 200 } : { pageSize: 200 },
  );
  const { data: tenantsData } = useListTenantsQuery({ pageSize: 200 });
  const prefilledUnitQuery = useGetUnitQuery(defaultUnitId ?? 0, { skip: !defaultUnitId });
  const prefilledTenantQuery = useGetTenantQuery(defaultTenantId ?? 0, {
    skip: !defaultTenantId,
  });
  const prefilledUnit = prefilledUnitQuery.data;
  const prefilledTenant = prefilledTenantQuery.data;
  const [createLease, { isLoading }] = useCreateLeaseMutation();

  const pageUnits = unitsData?.items ?? [];
  const units =
    prefilledUnit && !pageUnits.some((u) => u.id === prefilledUnit.id)
      ? [prefilledUnit, ...pageUnits]
      : pageUnits;

  const pageTenants = tenantsData?.items ?? [];
  const tenants =
    prefilledTenant && !pageTenants.some((t) => t.id === prefilledTenant.id)
      ? [prefilledTenant, ...pageTenants]
      : pageTenants;

  const [form, setForm] = useState<LeaseCreate>(() => ({
    ...createEmptyLeaseForm(),
    unitId: defaultUnitId ?? 0,
    tenantId: defaultTenantId ?? 0,
    tenants: defaultTenantId ? [{ tenantId: defaultTenantId, role: 1 }] : undefined,
  }));
  const [rentEdited, setRentEdited] = useState(false);
  const [error, setError] = useState("");

  const resolvedUnitId =
    form.unitId || defaultUnitId || units.find((u) => !u.isOccupied)?.id || units[0]?.id || 0;
  const resolvedTenantId = form.tenantId || defaultTenantId || tenants[0]?.id || 0;
  const needsPrefilledTenant =
    Boolean(defaultTenantId) &&
    resolvedTenantId === defaultTenantId &&
    !tenants.some((t) => t.id === defaultTenantId);
  const needsPrefilledUnit =
    Boolean(defaultUnitId) &&
    resolvedUnitId === defaultUnitId &&
    !units.some((u) => u.id === defaultUnitId);
  const prefillLoading =
    (needsPrefilledTenant && (prefilledTenantQuery.isLoading || prefilledTenantQuery.isFetching)) ||
    (needsPrefilledUnit && (prefilledUnitQuery.isLoading || prefilledUnitQuery.isFetching));
  const prefillTenantFailed = needsPrefilledTenant && prefilledTenantQuery.isError;
  const prefillUnitFailed = needsPrefilledUnit && prefilledUnitQuery.isError;
  const prefillBlocked = needsPrefilledTenant || needsPrefilledUnit;
  const matchedUnit = units.find((u) => u.id === resolvedUnitId);
  const resolvedRent = !rentEdited && matchedUnit ? matchedUnit.rent : form.monthlyRent;

  const effectiveForm: LeaseCreate = {
    ...form,
    unitId: resolvedUnitId,
    tenantId: resolvedTenantId,
    monthlyRent: resolvedRent,
  };

  const handleFormChange = (next: LeaseCreate) => {
    if (next.monthlyRent !== effectiveForm.monthlyRent) {
      setRentEdited(true);
    } else if (next.unitId !== effectiveForm.unitId && !rentEdited) {
      const nextUnit = units.find((u) => u.id === next.unitId);
      if (nextUnit) next = { ...next, monthlyRent: nextUnit.rent };
    }
    setForm(next);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (prefillLoading) {
      setError("Wait for the prefilled unit and tenant to finish loading.");
      return;
    }
    if (prefillBlocked) {
      setError("The prefilled unit or tenant could not be loaded. Retry or select another option.");
      return;
    }
    const built = buildLeaseBody(effectiveForm, units, tenants);
    if ("error" in built) {
      setError(built.error);
      return;
    }
    setError("");
    try {
      const created = await createLease(built.body).unwrap();
      dispatch(toastAdded("Lease created", "success"));
      if (mountedRef.current) {
        onClose();
        void navigate(`/leases/${created.id}`);
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(getErrorMessage(err, "Failed to save lease."));
      }
    }
  };

  return (
    <form onSubmit={submit}>
      <LeaseFields
        form={effectiveForm}
        setForm={handleFormChange}
        units={units}
        tenants={tenants}
        idPrefix="quick-lease"
      />
      {prefillLoading ? (
        <p role="status" className="mt-3 text-sm text-muted">
          Loading prefilled selection…
        </p>
      ) : null}
      {prefillTenantFailed || prefillUnitFailed ? (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 text-sm text-danger">
          <span>
            {getErrorMessage(
              prefillTenantFailed ? prefilledTenantQuery.error : prefilledUnitQuery.error,
              "Unable to load prefilled selection.",
            )}
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              if (prefillTenantFailed) void prefilledTenantQuery.refetch();
              if (prefillUnitFailed) void prefilledUnitQuery.refetch();
            }}
          >
            Retry
          </Button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="form-actions">
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={isLoading || prefillBlocked}>
          {isLoading ? "Saving..." : "Create Lease"}
        </Button>
      </div>
    </form>
  );
}

export function NewLeaseDrawer({
  open,
  onClose,
  defaultPropertyId,
  defaultUnitId,
  defaultTenantId,
}: NewLeaseDrawerProps) {
  return (
    <FormSheet
      open={open}
      title="New Lease"
      description="Create a lease agreement."
      onClose={onClose}
      wide
    >
      {open ? (
        <NewLeaseForm
          onClose={onClose}
          defaultPropertyId={defaultPropertyId}
          defaultUnitId={defaultUnitId}
          defaultTenantId={defaultTenantId}
        />
      ) : null}
    </FormSheet>
  );
}
