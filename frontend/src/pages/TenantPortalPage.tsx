import { useMemo, useState } from "react";
import Button from "../components/ui/Button";
import UserAvatar from "../components/ui/UserAvatar";
import PaymentReceiptModal from "../components/payments/PaymentReceiptModal";
import { formatCurrency } from "../lib/currency";
import { getErrorMessage } from "../lib/errors";
import PaginationControls from "./PaginationControls";
import useAuthHttp from "../hooks/useAuthHttp";
import { formatUtcDate } from "../lib/dates";
import { agreementStatusLabel, maintenanceStatusLabel, paymentMethodLabel } from "../lib/labels";
import {
  useCreateTenantMaintenanceMutation,
  useGetTenantAgreementsQuery,
  useGetTenantLeasesQuery,
  useGetTenantMaintenanceQuery,
  useGetTenantPaymentsQuery,
  useGetTenantProfileQuery,
  useGetTenantRentSummaryQuery,
  useSignTenantAgreementMutation,
  useUpdateTenantProfileMutation,
} from "../services/endpoints/tenantPortalApi";

export default function TenantPortalPage() {
  const [paymentsPage, setPaymentsPage] = useState(1);
  const [receiptPayment, setReceiptPayment] = useState<
    NonNullable<typeof payments.data>["items"][number] | null
  >(null);
  const [maintenancePage, setMaintenancePage] = useState(1);
  const [agreementsPage, setAgreementsPage] = useState(1);

  const profile = useGetTenantProfileQuery();
  const leases = useGetTenantLeasesQuery();
  const payments = useGetTenantPaymentsQuery({ page: paymentsPage, pageSize: 10 });
  const rent = useGetTenantRentSummaryQuery();
  const maintenance = useGetTenantMaintenanceQuery({ page: maintenancePage, pageSize: 10 });
  const agreements = useGetTenantAgreementsQuery({ page: agreementsPage, pageSize: 10 });
  const [signAgreement, signState] = useSignTenantAgreementMutation();
  const http = useAuthHttp();
  const [updateProfile, updateState] = useUpdateTenantProfileMutation();
  const [createMaintenance, createState] = useCreateTenantMaintenanceMutation();

  const [signingId, setSigningId] = useState<number | null>(null);
  const [signerName, setSignerName] = useState("");
  const [consent, setConsent] = useState(false);
  const [agreementNotice, setAgreementNotice] = useState<string | null>(null);
  const [agreementPdfError, setAgreementPdfError] = useState<string | null>(null);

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

  const receiptLease = receiptPayment
    ? (leases.data ?? []).find((item) => item.id === receiptPayment.leaseId)
    : undefined;
  const isLoadingReceiptDetails = Boolean(
    receiptPayment && ((profile.isLoading && !profile.data) || (leases.isLoading && !leases.data)),
  );
  const receipt = receiptPayment
    ? {
        payment: receiptPayment,
        tenantName: profile.data
          ? `${profile.data.firstName} ${profile.data.lastName}`.trim()
          : null,
        tenantEmail: profile.data?.email ?? null,
        propertyName: receiptLease?.propertyName ?? null,
        unitNumber: receiptPayment.unitNumber || receiptLease?.unitNumber || null,
      }
    : null;

  const openReceipt = (payment: NonNullable<typeof payments.data>["items"][number]) => {
    setReceiptPayment(payment);
  };

  const downloadAgreementPdf = async (agreementId: number) => {
    setAgreementPdfError(null);
    try {
      const response = await http<Blob>({
        url: `/tenant-portal/agreements/${agreementId}/pdf`,
        responseType: "blob",
      });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `lease-agreement-${agreementId}.pdf`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setAgreementPdfError("The agreement PDF could not be downloaded. Please try again.");
    }
  };

  const submitSignature = async (agreementId: number) => {
    if (!signerName.trim() || !consent) return;
    setAgreementNotice(null);
    try {
      await signAgreement({
        id: agreementId,
        signerName: signerName.trim(),
        consent,
      }).unwrap();
      setSigningId(null);
      setConsent(false);
      setAgreementNotice("Agreement signed. Thank you — a signed copy is available below.");
    } catch {
      // Mutation state renders the error below.
    }
  };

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
    <div className="w-full space-y-4 px-4 py-6 sm:px-6 lg:px-8">
      <header>
        <h1 className="page-title">My tenant portal</h1>
        <p className="text-sm text-muted">
          View your lease and payment details, and contact staff about maintenance.
        </p>
      </header>

      <section className="panel" aria-labelledby="portal-profile-title">
        <h2 id="portal-profile-title" className="panel-title">
          My profile
        </h2>
        <div className="p-5">
          {profile.isLoading ? <p className="text-sm text-muted">Loading profile...</p> : null}
          {profile.isError ? (
            <p role="alert" className="text-sm text-danger-dark">
              {getErrorMessage(profile.error, "Profile could not be loaded.")}
            </p>
          ) : null}
          {profile.data ? (
            <form onSubmit={savePhone} className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Name</p>
                <div className="mt-1 flex items-center gap-2.5">
                  <UserAvatar
                    name={`${profile.data.firstName} ${profile.data.lastName}`}
                    seed={profile.data.email}
                    size="md"
                  />
                  <p className="font-medium">
                    {profile.data.firstName} {profile.data.lastName}
                  </p>
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Email</p>
                <p className="font-medium break-all">{profile.data.email}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Account</p>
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
                  <p role="status" className="mb-2 text-sm text-success-dark">
                    {profileNotice}
                  </p>
                ) : null}
                {updateState.isError ? (
                  <p role="alert" className="mb-2 text-sm text-danger-dark">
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
          {leases.isLoading ? <p className="text-sm text-muted">Loading lease...</p> : null}
          {leases.isError ? (
            <p role="alert" className="text-sm text-danger-dark">
              {getErrorMessage(leases.error, "Lease details could not be loaded.")}
            </p>
          ) : null}
          {leases.data?.length === 0 ? (
            <p className="text-sm text-muted">No lease is currently linked to your account.</p>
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
                        ? "bg-success-soft text-success-dark"
                        : "bg-surface-muted text-muted"
                    }`}
                  >
                    {lease.isActive ? "Active" : "Not active"}
                  </span>
                </div>
                <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-muted">Term</dt>
                    <dd>
                      {formatUtcDate(lease.startDateUtc, "Unavailable")} to{" "}
                      {formatUtcDate(lease.endDateUtc, "Unavailable")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Monthly rent</dt>
                    <dd>{formatCurrency(lease.monthlyRent)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Security deposit</dt>
                    <dd>{formatCurrency(lease.securityDeposit)}</dd>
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
          {rent.isLoading ? <p className="text-sm text-muted">Loading balance...</p> : null}
          {rent.isError ? (
            <p role="alert" className="text-sm text-danger-dark">
              {getErrorMessage(rent.error, "Rent balance could not be loaded.")}
            </p>
          ) : null}
          {rent.data?.length === 0 ? (
            <p className="text-sm text-muted">No rent balance is available for your account.</p>
          ) : null}
          <div className="space-y-4">
            {(rent.data ?? []).map((summary) => (
              <article key={summary.leaseId} className="rounded-lg border border-line p-4">
                <h3 className="font-semibold">Unit {summary.unitNumber}</h3>
                {!summary.isComplete ? (
                  <p role="alert" className="mt-2 text-sm text-warning-dark">
                    {summary.incompleteReason ??
                      "This historical balance could not be calculated from the available lease data."}
                  </p>
                ) : (
                  <>
                    <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-4">
                      <div>
                        <dt className="text-muted">Accrued</dt>
                        <dd>{formatCurrency(summary.totalCharged)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted">Paid</dt>
                        <dd>{formatCurrency(summary.totalPaid)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted">Balance due</dt>
                        <dd className="font-semibold">{formatCurrency(summary.balanceDue)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted">Credit</dt>
                        <dd>{formatCurrency(summary.creditBalance)}</dd>
                      </div>
                    </dl>
                    <p className="mt-2 text-xs text-muted">
                      Calculated as of {formatUtcDate(summary.asOfUtc, "Unavailable")} using monthly
                      charges, prorated partial months, and oldest-charge-first payment allocation.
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
          {payments.isLoading ? <p className="text-sm text-muted">Loading payments...</p> : null}
          {payments.isError ? (
            <p role="alert" className="text-sm text-danger-dark">
              {getErrorMessage(payments.error, "Payment history could not be loaded.")}
            </p>
          ) : null}
          {payments.data?.total === 0 ? (
            <p className="text-sm text-muted">No payments have been recorded yet.</p>
          ) : null}
          {payments.data && payments.data.items.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-muted">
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
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Reference
                    </th>
                    <th scope="col" className="py-2 font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {payments.data.items.map((payment) => (
                    <tr key={payment.id} className="border-b border-line/70">
                      <td className="py-2 pr-4">
                        {formatUtcDate(payment.paidOnUtc, "Unavailable")}
                      </td>
                      <td className="py-2 pr-4">{payment.unitNumber}</td>
                      <td className="py-2 pr-4">{formatCurrency(payment.amount)}</td>
                      <td className="py-2 pr-4">{paymentMethodLabel(payment.method, "Other")}</td>
                      <td className="py-2 pr-4">{payment.reference || "—"}</td>
                      <td className="py-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => openReceipt(payment)}
                        >
                          View Receipt
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {payments.data && payments.data.total > payments.data.pageSize ? (
            <PaginationControls
              page={payments.data.page}
              pageSize={payments.data.pageSize}
              total={payments.data.total}
              onPageChange={setPaymentsPage}
            />
          ) : null}
        </div>
      </section>

      <section className="panel" aria-labelledby="portal-agreements-title">
        <h2 id="portal-agreements-title" className="panel-title">
          Lease agreements
        </h2>
        <div className="space-y-3 p-5">
          {agreements.isLoading ? (
            <p className="text-sm text-muted">Loading agreements...</p>
          ) : null}
          {agreements.isError ? (
            <p role="alert" className="text-sm text-danger-dark">
              {getErrorMessage(agreements.error, "Agreements could not be loaded.")}
            </p>
          ) : null}
          {agreements.data?.total === 0 ? (
            <p className="text-sm text-muted">
              No agreements have been issued for your account yet.
            </p>
          ) : null}
          {agreementNotice ? (
            <p role="status" className="text-sm text-success-dark">
              {agreementNotice}
            </p>
          ) : null}
          {agreementPdfError ? (
            <p role="alert" className="text-sm text-danger-dark">
              {agreementPdfError}
            </p>
          ) : null}
          {(agreements.data?.items ?? []).map((agreement) => (
            <article key={agreement.id} className="rounded-lg border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">
                  {agreement.propertyName} · Unit {agreement.unitNumber}
                </h3>
                <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand-dark">
                  {agreementStatusLabel(agreement.status)}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted">
                Version {agreement.version} · {formatUtcDate(agreement.startDateUtc, "Unavailable")}{" "}
                to {formatUtcDate(agreement.endDateUtc, "Unavailable")} ·{" "}
                {formatCurrency(agreement.monthlyRent)}
                /month
              </p>
              {agreement.status === "Signed" ? (
                <p className="mt-2 text-sm text-ink-soft">
                  Signed by {agreement.tenantSignerName} on{" "}
                  {agreement.tenantSignedAtUtc
                    ? formatUtcDate(agreement.tenantSignedAtUtc, "Unavailable")
                    : "—"}
                </p>
              ) : null}
              {agreement.status === "PendingSignature" ? (
                <p className="mt-2 text-sm text-warning-dark">
                  Please review and sign this agreement
                  {agreement.expiresAtUtc
                    ? ` before ${formatUtcDate(agreement.expiresAtUtc, "Unavailable")}`
                    : ""}
                  .
                </p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2 py-1 text-xs"
                  aria-label={`Download PDF agreement ${agreement.id}`}
                  onClick={() => void downloadAgreementPdf(agreement.id)}
                >
                  Download PDF
                </Button>
                {agreement.status === "PendingSignature" ? (
                  <Button
                    type="button"
                    className="px-2 py-1 text-xs"
                    aria-label={`Sign agreement ${agreement.id}`}
                    onClick={() => {
                      setSigningId(agreement.id);
                      setSignerName(
                        profile.data
                          ? `${profile.data.firstName} ${profile.data.lastName}`.trim()
                          : "",
                      );
                      setConsent(false);
                    }}
                  >
                    Sign agreement
                  </Button>
                ) : null}
              </div>
              {signingId === agreement.id ? (
                <form
                  className="mt-4 space-y-3 border-t border-line pt-4"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void submitSignature(agreement.id);
                  }}
                >
                  <div className="field">
                    <label htmlFor="agreement-signer-name" className="field-label">
                      Type your full name to sign
                    </label>
                    <input
                      id="agreement-signer-name"
                      className="field-input"
                      value={signerName}
                      onChange={(event) => setSignerName(event.target.value)}
                      required
                    />
                  </div>
                  <label className="flex items-start gap-2 text-sm text-ink-soft">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={consent}
                      onChange={(event) => setConsent(event.target.checked)}
                    />
                    <span>
                      I confirm that I have read and agree to this agreement (version{" "}
                      {agreement.version}) and that this electronic signature represents my consent.
                    </span>
                  </label>
                  {signState.isError ? (
                    <p role="alert" className="text-sm text-danger-dark">
                      {getErrorMessage(signState.error, "The agreement could not be signed.")}
                    </p>
                  ) : null}
                  <Button disabled={signState.isLoading || !signerName.trim() || !consent}>
                    {signState.isLoading ? "Signing..." : "Sign electronically"}
                  </Button>
                </form>
              ) : null}
            </article>
          ))}
          {agreements.data && agreements.data.total > agreements.data.pageSize ? (
            <PaginationControls
              page={agreements.data.page}
              pageSize={agreements.data.pageSize}
              total={agreements.data.total}
              onPageChange={setAgreementsPage}
            />
          ) : null}
        </div>
      </section>

      <section className="panel" aria-labelledby="portal-maintenance-title">
        <h2 id="portal-maintenance-title" className="panel-title">
          Maintenance requests
        </h2>
        <div className="space-y-5 p-5">
          {maintenance.isLoading ? <p className="text-sm text-muted">Loading requests...</p> : null}
          {maintenance.isError ? (
            <p role="alert" className="text-sm text-danger-dark">
              {getErrorMessage(maintenance.error, "Maintenance requests could not be loaded.")}
            </p>
          ) : null}
          {maintenance.data?.total === 0 ? (
            <p className="text-sm text-muted">You have no maintenance requests yet.</p>
          ) : null}
          <div className="space-y-3">
            {(maintenance.data?.items ?? []).map((request) => (
              <article key={request.id} className="rounded-lg border border-line p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">{request.title}</h3>
                  <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand-dark">
                    {maintenanceStatusLabel(request.status)}
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted">
                  {request.propertyName}
                  {request.unitNumber ? ` · Unit ${request.unitNumber}` : ""}
                </p>
                {request.description ? (
                  <p className="mt-2 text-sm text-ink-soft">{request.description}</p>
                ) : null}
                <p className="mt-2 text-xs text-muted">
                  Submitted {formatUtcDate(request.createdAtUtc, "Unavailable")}
                </p>
              </article>
            ))}
          </div>

          {maintenance.data && maintenance.data.total > maintenance.data.pageSize ? (
            <PaginationControls
              page={maintenance.data.page}
              pageSize={maintenance.data.pageSize}
              total={maintenance.data.total}
              onPageChange={setMaintenancePage}
            />
          ) : null}

          <form onSubmit={submitMaintenance} className="space-y-3 border-t border-line pt-5">
            <h3 className="font-semibold">Submit a request</h3>
            {activeUnits.length === 0 ? (
              <p className="text-sm text-muted">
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
              <p role="status" className="text-sm text-success-dark">
                {maintenanceNotice}
              </p>
            ) : null}
            {createState.isError ? (
              <p role="alert" className="text-sm text-danger-dark">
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

      <PaymentReceiptModal
        open={receipt !== null}
        receipt={receipt}
        isLoadingDetails={isLoadingReceiptDetails}
        onClose={() => setReceiptPayment(null)}
      />
    </div>
  );
}
