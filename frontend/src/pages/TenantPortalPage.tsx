import { useMemo, useState } from "react";
import Button from "../components/ui/Button";
import { getErrorMessage } from "../lib/errors";
import {
  useCreateTenantMaintenanceMutation,
  useGetTenantLeasesQuery,
  useGetTenantMaintenanceQuery,
  useGetTenantPaymentsQuery,
  useGetTenantProfileQuery,
  useGetTenantRentSummaryQuery,
  useUpdateTenantProfileMutation,
} from "../services/endpoints/tenantPortalApi";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const dateFormatter = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const maintenanceStatuses: Record<number, string> = {
  1: "Open",
  2: "In progress",
  3: "On hold",
  4: "Resolved",
  5: "Closed",
};

const paymentMethods: Record<number, string> = {
  1: "Cash",
  2: "Card",
  3: "Bank transfer",
  4: "Cheque",
  5: "Online gateway",
};

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unavailable" : dateFormatter.format(date);
}

export default function TenantPortalPage() {
  const profile = useGetTenantProfileQuery();
  const leases = useGetTenantLeasesQuery();
  const payments = useGetTenantPaymentsQuery();
  const rent = useGetTenantRentSummaryQuery();
  const maintenance = useGetTenantMaintenanceQuery();
  const [updateProfile, updateState] = useUpdateTenantProfileMutation();
  const [createMaintenance, createState] = useCreateTenantMaintenanceMutation();

  const [phoneEdit, setPhoneEdit] = useState<string | null>(null);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  const [unitEdit, setUnitEdit] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [maintenanceNotice, setMaintenanceNotice] = useState<string | null>(null);

  const activeUnits = useMemo(
    () => (leases.data ?? []).filter((lease) => lease.isActive),
    [leases.data],
  );

  const phone = phoneEdit ?? profile.data?.phone ?? "";
  const unitId = unitEdit || (activeUnits[0] ? String(activeUnits[0].unitId) : "");

  const savePhone = async (event: React.FormEvent) => {
    event.preventDefault();
    setProfileNotice(null);
    try {
      const updated = await updateProfile({ phone: phone.trim() || null }).unwrap();
      setPhoneEdit(updated.phone ?? "");
      setProfileNotice("Contact details saved.");
    } catch {
      // Mutation state renders the error below.
    }
  };

  const submitMaintenance = async (event: React.FormEvent) => {
    event.preventDefault();
    setMaintenanceNotice(null);
    if (!unitId || !title.trim()) return;

    try {
      await createMaintenance({
        unitId: Number(unitId),
        title: title.trim(),
        description: description.trim() || undefined,
      }).unwrap();
      setTitle("");
      setDescription("");
      setMaintenanceNotice("Maintenance request submitted.");
    } catch {
      // Mutation state renders the error below.
    }
  };

  return (
    <div className="space-y-4 p-4">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">My tenant portal</h1>
        <p className="text-sm text-slate-600">
          View your lease and payment details, and contact staff about maintenance.
        </p>
      </header>

      <section className="panel" aria-labelledby="portal-profile-title">
        <h2 id="portal-profile-title" className="panel-title">
          My profile
        </h2>
        <div className="p-5">
          {profile.isLoading ? <p className="text-sm text-slate-500">Loading profile...</p> : null}
          {profile.isError ? (
            <p role="alert" className="text-sm text-red-700">
              {getErrorMessage(profile.error, "Profile could not be loaded.")}
            </p>
          ) : null}
          {profile.data ? (
            <form onSubmit={savePhone} className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Name</p>
                <p className="font-medium">
                  {profile.data.firstName} {profile.data.lastName}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Email
                </p>
                <p className="font-medium break-all">{profile.data.email}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Account
                </p>
                <p className="font-medium">{profile.data.username}</p>
              </div>
              <div className="field">
                <label htmlFor="portal-phone" className="field-label">
                  Phone
                </label>
                <input
                  id="portal-phone"
                  className="field-input"
                  value={phone}
                  onChange={(event) => setPhoneEdit(event.target.value)}
                  placeholder="Contact phone"
                  maxLength={50}
                />
              </div>
              <div className="sm:col-span-2">
                {profileNotice ? (
                  <p role="status" className="mb-2 text-sm text-emerald-700">
                    {profileNotice}
                  </p>
                ) : null}
                {updateState.isError ? (
                  <p role="alert" className="mb-2 text-sm text-red-700">
                    {getErrorMessage(updateState.error, "Contact details could not be saved.")}
                  </p>
                ) : null}
                <Button disabled={updateState.isLoading}>
                  {updateState.isLoading ? "Saving..." : "Save contact details"}
                </Button>
              </div>
            </form>
          ) : null}
        </div>
      </section>

      <section className="panel" aria-labelledby="portal-lease-title">
        <h2 id="portal-lease-title" className="panel-title">
          My lease
        </h2>
        <div className="p-5">
          {leases.isLoading ? <p className="text-sm text-slate-500">Loading lease...</p> : null}
          {leases.isError ? (
            <p role="alert" className="text-sm text-red-700">
              {getErrorMessage(leases.error, "Lease details could not be loaded.")}
            </p>
          ) : null}
          {leases.data?.length === 0 ? (
            <p className="text-sm text-slate-500">No lease is currently linked to your account.</p>
          ) : null}
          <div className="space-y-3">
            {(leases.data ?? []).map((lease) => (
              <article key={lease.id} className="rounded-lg border border-line p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">
                    {lease.propertyName} &middot; Unit {lease.unitNumber}
                  </h3>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                      lease.isActive
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {lease.isActive ? "Active" : "Not active"}
                  </span>
                </div>
                <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-slate-500">Term</dt>
                    <dd>
                      {formatDate(lease.startDateUtc)} to {formatDate(lease.endDateUtc)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Monthly rent</dt>
                    <dd>{money.format(lease.monthlyRent)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Security deposit</dt>
                    <dd>{money.format(lease.securityDeposit)}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="portal-balance-title">
        <h2 id="portal-balance-title" className="panel-title">
          Rent balance
        </h2>
        <div className="p-5">
          {rent.isLoading ? <p className="text-sm text-slate-500">Loading balance...</p> : null}
          {rent.isError ? (
            <p role="alert" className="text-sm text-red-700">
              {getErrorMessage(rent.error, "Rent balance could not be loaded.")}
            </p>
          ) : null}
          {rent.data?.length === 0 ? (
            <p className="text-sm text-slate-500">No rent balance is available for your account.</p>
          ) : null}
          <div className="space-y-4">
            {(rent.data ?? []).map((summary) => (
              <article key={summary.leaseId} className="rounded-lg border border-line p-4">
                <h3 className="font-semibold">Unit {summary.unitNumber}</h3>
                {!summary.isComplete ? (
                  <p role="alert" className="mt-2 text-sm text-amber-700">
                    {summary.incompleteReason ??
                      "This historical balance could not be calculated from the available lease data."}
                  </p>
                ) : (
                  <>
                    <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-4">
                      <div>
                        <dt className="text-slate-500">Accrued</dt>
                        <dd>{money.format(summary.totalCharged)}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Paid</dt>
                        <dd>{money.format(summary.totalPaid)}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Balance due</dt>
                        <dd className="font-semibold">{money.format(summary.balanceDue)}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Credit</dt>
                        <dd>{money.format(summary.creditBalance)}</dd>
                      </div>
                    </dl>
                    <p className="mt-2 text-xs text-slate-500">
                      Calculated as of {formatDate(summary.asOfUtc)} using monthly charges, prorated
                      partial months, and oldest-charge-first payment allocation.
                    </p>
                  </>
                )}
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="portal-payments-title">
        <h2 id="portal-payments-title" className="panel-title">
          Payment history
        </h2>
        <div className="p-5">
          {payments.isLoading ? (
            <p className="text-sm text-slate-500">Loading payments...</p>
          ) : null}
          {payments.isError ? (
            <p role="alert" className="text-sm text-red-700">
              {getErrorMessage(payments.error, "Payment history could not be loaded.")}
            </p>
          ) : null}
          {payments.data?.length === 0 ? (
            <p className="text-sm text-slate-500">No payments have been recorded yet.</p>
          ) : null}
          {payments.data && payments.data.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-slate-500">
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Date
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Unit
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Amount
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Method
                    </th>
                    <th scope="col" className="py-2 font-medium">
                      Reference
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {payments.data.map((payment) => (
                    <tr key={payment.id} className="border-b border-line/70">
                      <td className="py-2 pr-4">{formatDate(payment.paidOnUtc)}</td>
                      <td className="py-2 pr-4">{payment.unitNumber}</td>
                      <td className="py-2 pr-4">{money.format(payment.amount)}</td>
                      <td className="py-2 pr-4">{paymentMethods[payment.method] ?? "Other"}</td>
                      <td className="py-2">{payment.reference || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </section>

      <section className="panel" aria-labelledby="portal-maintenance-title">
        <h2 id="portal-maintenance-title" className="panel-title">
          Maintenance requests
        </h2>
        <div className="space-y-5 p-5">
          {maintenance.isLoading ? (
            <p className="text-sm text-slate-500">Loading requests...</p>
          ) : null}
          {maintenance.isError ? (
            <p role="alert" className="text-sm text-red-700">
              {getErrorMessage(maintenance.error, "Maintenance requests could not be loaded.")}
            </p>
          ) : null}
          {maintenance.data?.length === 0 ? (
            <p className="text-sm text-slate-500">You have no maintenance requests yet.</p>
          ) : null}
          <div className="space-y-3">
            {(maintenance.data ?? []).map((request) => (
              <article key={request.id} className="rounded-lg border border-line p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">{request.title}</h3>
                  <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand-dark">
                    {maintenanceStatuses[request.status] ?? "Unknown"}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  {request.propertyName}
                  {request.unitNumber ? ` · Unit ${request.unitNumber}` : ""}
                </p>
                {request.description ? (
                  <p className="mt-2 text-sm text-slate-700">{request.description}</p>
                ) : null}
                <p className="mt-2 text-xs text-slate-500">
                  Submitted {formatDate(request.createdAtUtc)}
                </p>
              </article>
            ))}
          </div>

          <form onSubmit={submitMaintenance} className="space-y-3 border-t border-line pt-5">
            <h3 className="font-semibold">Submit a request</h3>
            {activeUnits.length === 0 ? (
              <p className="text-sm text-slate-500">
                A request can be submitted when you have an active lease.
              </p>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="field">
                <label htmlFor="maintenance-unit" className="field-label">
                  Unit
                </label>
                <select
                  id="maintenance-unit"
                  className="field-input"
                  value={unitId}
                  onChange={(event) => setUnitEdit(event.target.value)}
                  disabled={activeUnits.length === 0}
                >
                  {activeUnits.map((lease) => (
                    <option key={lease.unitId} value={lease.unitId}>
                      {lease.propertyName} · {lease.unitNumber}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="maintenance-title" className="field-label">
                  Title
                </label>
                <input
                  id="maintenance-title"
                  className="field-input"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  maxLength={200}
                  required
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="maintenance-description" className="field-label">
                Description
              </label>
              <textarea
                id="maintenance-description"
                className="field-input min-h-24"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={2000}
              />
            </div>
            {maintenanceNotice ? (
              <p role="status" className="text-sm text-emerald-700">
                {maintenanceNotice}
              </p>
            ) : null}
            {createState.isError ? (
              <p role="alert" className="text-sm text-red-700">
                {getErrorMessage(createState.error, "The request could not be submitted.")}
              </p>
            ) : null}
            <Button
              disabled={
                createState.isLoading || activeUnits.length === 0 || !title.trim() || !unitId
              }
            >
              {createState.isLoading ? "Submitting..." : "Submit request"}
            </Button>
          </form>
        </div>
      </section>
    </div>
  );
}
