import { useState } from "react";
import Button from "../components/ui/Button";
import UserAvatar from "../components/ui/UserAvatar";
import RoleGate from "../features/auth/RoleGate";
import { useAppSelector } from "../app/hooks";
import useAuthHttp from "../hooks/useAuthHttp";
import { getErrorMessage } from "../lib/errors";
import { formatCurrency } from "../lib/currency";
import { formatUtcDate } from "../lib/dates";
import { agreementStatusLabel } from "../lib/labels";
import { useListPropertiesQuery } from "../services/endpoints/propertiesApi";
import { useListLeasesQuery } from "../services/endpoints/leasesApi";
import {
  useCreateDocumentMutation,
  useGetDocumentQuery,
  useIssueDocumentMutation,
  useListDocumentsQuery,
  useRenewDocumentMutation,
  useUpdateDocumentMutation,
  useVoidDocumentMutation,
  type LeaseAgreement,
} from "../services/endpoints/documentsApi";
import PaginationControls from "./PaginationControls";

const statusStyles: Record<string, string> = {
  Draft: "bg-surface-muted text-muted",
  PendingSignature: "bg-warning-soft text-warning-dark",
  Signed: "bg-success-soft text-success-dark",
  Expired: "bg-danger-soft text-danger-dark",
  Void: "bg-surface-muted text-muted",
};

const statusOptions = ["Draft", "PendingSignature", "Signed", "Expired", "Void"];

type DraftForm = {
  startDateUtc: string;
  endDateUtc: string;
  monthlyRent: string;
  securityDeposit: string;
  paymentDueDay: string;
  termsText: string;
};

function toLocalInput(iso: string) {
  // Convert the UTC instant to the browser's local wall-clock time for
  // datetime-local inputs, so an unchanged open/save round-trip preserves
  // the exact original instant in any timezone.
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function formFromAgreement(agreement: LeaseAgreement): DraftForm {
  return {
    startDateUtc: toLocalInput(agreement.startDateUtc),
    endDateUtc: toLocalInput(agreement.endDateUtc),
    monthlyRent: String(agreement.monthlyRent),
    securityDeposit: String(agreement.securityDeposit),
    paymentDueDay: String(agreement.paymentDueDay),
    termsText: agreement.termsText,
  };
}

export default function DocumentsPage() {
  const role = useAppSelector((state) => state.auth.user?.role);
  const canManage = role === "Admin" || role === "Manager";
  const currentUsername = useAppSelector((state) => state.auth.user?.username ?? "");
  const http = useAuthHttp();

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [propertyId, setPropertyId] = useState("");
  const [page, setPage] = useState(1);

  const [leaseId, setLeaseId] = useState("");
  const [createDueDay, setCreateDueDay] = useState("1");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [signerName, setSignerName] = useState(currentUsername);
  const [voidingId, setVoidingId] = useState<number | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState<DraftForm | null>(null);

  const documents = useListDocumentsQuery({
    page,
    pageSize: 20,
    search: search.trim() || undefined,
    status: status || undefined,
    propertyId: propertyId ? Number(propertyId) : undefined,
  });
  const properties = useListPropertiesQuery({ pageSize: 100 });
  const leases = useListLeasesQuery({ pageSize: 100, active: true });
  const selected = useGetDocumentQuery(selectedId ?? 0, { skip: selectedId === null });

  const [createDocument, createState] = useCreateDocumentMutation();
  const [updateDocument, updateState] = useUpdateDocumentMutation();
  const [issueDocument, issueState] = useIssueDocumentMutation();
  const [voidDocument, voidState] = useVoidDocumentMutation();
  const [renewDocument, renewState] = useRenewDocumentMutation();

  const openAgreement = (agreement: LeaseAgreement) => {
    setSelectedId(agreement.id);
    setFormError(null);
    setForm(canManage && agreement.status === "Draft" ? formFromAgreement(agreement) : null);
  };

  const mutationError =
    createState.error ??
    updateState.error ??
    issueState.error ??
    voidState.error ??
    renewState.error ??
    null;

  const openPdf = async (id: number, mode: "download" | "preview") => {
    setPdfError(null);
    try {
      const response = await http<Blob>({ url: `/documents/${id}/pdf`, responseType: "blob" });
      const url = URL.createObjectURL(response.data);
      if (mode === "preview") {
        window.open(url, "_blank", "noopener,noreferrer");
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } else {
        const link = document.createElement("a");
        link.href = url;
        link.download = `lease-agreement-${id}.pdf`;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch {
      setPdfError("The PDF could not be loaded. Please try again.");
    }
  };

  const create = async () => {
    if (!leaseId) return;
    setNotice(null);
    try {
      const created = await createDocument({
        leaseId: Number(leaseId),
        paymentDueDay: Number(createDueDay) || 1,
      }).unwrap();
      openAgreement(created);
      setNotice("Draft agreement generated from the lease terms.");
    } catch {
      // Mutation state renders the error below.
    }
  };

  const saveDraft = async () => {
    if (!selected.data || !form) return;
    setNotice(null);
    setFormError(null);
    const startDateUtc = fromLocalInput(form.startDateUtc);
    const endDateUtc = fromLocalInput(form.endDateUtc);
    if (!startDateUtc || !endDateUtc) {
      setFormError("Lease start and end dates are required.");
      return;
    }
    try {
      const updated = await updateDocument({
        id: selected.data.id,
        body: {
          startDateUtc,
          endDateUtc,
          monthlyRent: Number(form.monthlyRent),
          securityDeposit: Number(form.securityDeposit),
          paymentDueDay: Number(form.paymentDueDay),
          termsText: form.termsText.trim(),
        },
      }).unwrap();
      setForm(formFromAgreement(updated));
      setNotice("Draft saved.");
    } catch {
      // Mutation state renders the error below.
    }
  };

  const issue = async () => {
    if (!selected.data) return;
    setNotice(null);
    try {
      await issueDocument({
        id: selected.data.id,
        managerSignerName: signerName.trim() || undefined,
      }).unwrap();
      setNotice("Agreement issued to the tenant for signature.");
    } catch {
      // Mutation state renders the error below.
    }
  };

  const confirmVoid = async () => {
    if (voidingId === null || !voidReason.trim()) return;
    setNotice(null);
    try {
      await voidDocument({ id: voidingId, reason: voidReason.trim() }).unwrap();
      setVoidingId(null);
      setVoidReason("");
      setNotice("Agreement voided.");
    } catch {
      // Mutation state renders the error below.
    }
  };

  const renew = async (agreement: LeaseAgreement) => {
    setNotice(null);
    try {
      const renewed = await renewDocument(agreement.id).unwrap();
      openAgreement(renewed);
      setNotice("Renewal agreement generated as a new draft.");
    } catch {
      // Mutation state renders the error below.
    }
  };

  const applyFilter = (change: () => void) => {
    change();
    setPage(1);
  };

  const items = documents.data?.items ?? [];

  return (
    <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
        <div>
          <h1 className="page-title">Documents</h1>
          <p className="text-sm text-muted">
            Lease agreements are generated in the application from built-in templates — no uploads.
            Drafts can be edited, issued for tenant signature, renewed, or voided.
          </p>
        </div>
      </div>

      <RoleGate allow={["Admin", "Manager"]}>
        <section className="panel mb-6" aria-labelledby="document-create-title">
          <h2 id="document-create-title" className="panel-title">
            Generate agreement from a lease
          </h2>
          <div className="flex flex-wrap items-end gap-3 p-5">
            <div className="field min-w-64 flex-1">
              <label htmlFor="document-lease" className="field-label">
                Lease
              </label>
              <select
                id="document-lease"
                className="field-input"
                value={leaseId}
                onChange={(event) => setLeaseId(event.target.value)}
                disabled={leases.isLoading || (leases.data?.items.length ?? 0) === 0}
              >
                <option value="">
                  {leases.isLoading ? "Loading leases..." : "Select a lease"}
                </option>
                {(leases.data?.items ?? []).map((lease) => (
                  <option key={lease.id} value={lease.id}>
                    Lease #{lease.id} · Unit {lease.unitId} · Tenant {lease.tenantId} ·{" "}
                    {formatCurrency(lease.monthlyRent)}/mo
                  </option>
                ))}
              </select>
            </div>
            <div className="field w-36">
              <label htmlFor="document-due-day" className="field-label">
                Rent due day
              </label>
              <input
                id="document-due-day"
                type="number"
                min={1}
                max={28}
                className="field-input"
                value={createDueDay}
                onChange={(event) => setCreateDueDay(event.target.value)}
              />
            </div>
            <Button disabled={createState.isLoading || !leaseId} onClick={() => void create()}>
              {createState.isLoading ? "Generating..." : "Generate draft"}
            </Button>
          </div>
        </section>
      </RoleGate>

      <section className="panel mb-6" aria-labelledby="document-filters-title">
        <h2 id="document-filters-title" className="panel-title">
          Find agreements
        </h2>
        <div className="flex flex-wrap items-end gap-3 p-5">
          <div className="field min-w-56 flex-1">
            <label htmlFor="document-search" className="field-label">
              Search
            </label>
            <input
              id="document-search"
              className="field-input"
              placeholder="Property, unit, tenant name or email"
              value={search}
              onChange={(event) => applyFilter(() => setSearch(event.target.value))}
            />
          </div>
          <div className="field">
            <label htmlFor="document-status" className="field-label">
              Status
            </label>
            <select
              id="document-status"
              className="field-input"
              value={status}
              onChange={(event) => applyFilter(() => setStatus(event.target.value))}
            >
              <option value="">All statuses</option>
              {statusOptions.map((option) => (
                <option key={option} value={option}>
                  {option === "PendingSignature" ? "Pending signature" : option}
                </option>
              ))}
            </select>
          </div>
          <div className="field min-w-48">
            <label htmlFor="document-property" className="field-label">
              Property
            </label>
            <select
              id="document-property"
              className="field-input"
              value={propertyId}
              onChange={(event) => applyFilter(() => setPropertyId(event.target.value))}
              disabled={properties.isLoading}
            >
              <option value="">All properties</option>
              {(properties.data?.items ?? []).map((property) => (
                <option key={property.id} value={property.id}>
                  {property.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {notice ? (
        <p
          role="status"
          className="mb-4 rounded-lg bg-success-soft px-3 py-2 text-sm text-success-dark"
        >
          {notice}
        </p>
      ) : null}
      {mutationError ? (
        <p
          role="alert"
          className="mb-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-dark"
        >
          {getErrorMessage(mutationError, "The document action failed.")}
        </p>
      ) : null}
      {pdfError ? (
        <p
          role="alert"
          className="mb-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-dark"
        >
          {pdfError}
        </p>
      ) : null}

      <section className="panel" aria-labelledby="document-list-title">
        <h2 id="document-list-title" className="panel-title">
          Agreements
        </h2>
        <div className="p-5">
          {documents.isLoading ? <p className="text-sm text-muted">Loading documents...</p> : null}
          {documents.isError ? (
            <p role="alert" className="text-sm text-danger-dark">
              {getErrorMessage(documents.error, "Documents could not be loaded.")}
            </p>
          ) : null}
          {documents.data && items.length === 0 ? (
            <p className="text-sm text-muted">No agreements match these filters.</p>
          ) : null}
          {items.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Agreement
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Tenant
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Status
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Rent
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Created
                    </th>
                    <th scope="col" className="py-2 font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((agreement) => (
                    <tr key={agreement.id} className="border-b border-line/70">
                      <td className="py-2 pr-4">
                        <span className="font-medium">#{agreement.id}</span> v{agreement.version}
                        <span className="block text-xs text-muted">
                          {agreement.propertyName} · Unit {agreement.unitNumber}
                        </span>
                      </td>
                      <td className="py-2 pr-4">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <UserAvatar
                            name={agreement.tenantName}
                            seed={agreement.tenantEmail}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <span className="block">{agreement.tenantName}</span>
                            <span className="block text-xs text-muted">
                              {agreement.tenantEmail}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-2 pr-4">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                            statusStyles[agreement.status] ?? "bg-surface-muted text-muted"
                          }`}
                        >
                          {agreement.status === "PendingSignature"
                            ? "Pending signature"
                            : agreement.status}
                        </span>
                      </td>
                      <td className="py-2 pr-4">{formatCurrency(agreement.monthlyRent)}</td>
                      <td className="py-2 pr-4">{formatUtcDate(agreement.createdAtUtc)}</td>
                      <td className="py-2">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            className="px-2 py-1 text-xs"
                            aria-label={`Download PDF agreement ${agreement.id}`}
                            onClick={() => void openPdf(agreement.id, "download")}
                          >
                            Download PDF
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            className="px-2 py-1 text-xs"
                            aria-label={`Preview agreement ${agreement.id} PDF`}
                            onClick={() => void openPdf(agreement.id, "preview")}
                          >
                            Preview
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            className="px-2 py-1 text-xs"
                            aria-label={`Open agreement ${agreement.id}`}
                            onClick={() => openAgreement(agreement)}
                          >
                            Open
                          </Button>
                          <RoleGate allow={["Admin", "Manager"]}>
                            {agreement.status === "Signed" || agreement.status === "Expired" ? (
                              <Button
                                type="button"
                                variant="secondary"
                                className="px-2 py-1 text-xs"
                                aria-label={`Renew agreement ${agreement.id}`}
                                disabled={renewState.isLoading}
                                onClick={() => void renew(agreement)}
                              >
                                Renew
                              </Button>
                            ) : null}
                            {agreement.status !== "Void" ? (
                              <Button
                                type="button"
                                variant="danger"
                                className="px-2 py-1 text-xs"
                                aria-label={`Void agreement ${agreement.id}`}
                                onClick={() => {
                                  setVoidingId(agreement.id);
                                  setVoidReason("");
                                }}
                              >
                                Void
                              </Button>
                            ) : null}
                          </RoleGate>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {voidingId !== null ? (
            <div className="mt-4 flex flex-wrap items-end gap-3 rounded-lg border border-line p-4">
              <div className="field min-w-64 flex-1">
                <label htmlFor="document-void-reason" className="field-label">
                  Reason for voiding agreement #{voidingId}
                </label>
                <input
                  id="document-void-reason"
                  className="field-input"
                  value={voidReason}
                  onChange={(event) => setVoidReason(event.target.value)}
                />
              </div>
              <Button
                variant="danger"
                disabled={voidState.isLoading || voidReason.trim().length < 3}
                onClick={() => void confirmVoid()}
              >
                Confirm void
              </Button>
              <Button type="button" variant="secondary" onClick={() => setVoidingId(null)}>
                Cancel
              </Button>
            </div>
          ) : null}

          {documents.data && documents.data.total > documents.data.pageSize ? (
            <PaginationControls
              page={documents.data.page}
              pageSize={documents.data.pageSize}
              total={documents.data.total}
              onPageChange={setPage}
            />
          ) : null}
        </div>
      </section>

      {selected.data ? (
        <section className="panel mt-6" aria-labelledby="document-editor-title">
          <h2 id="document-editor-title" className="panel-title">
            Agreement #{selected.data.id} — version {selected.data.version} (
            {agreementStatusLabel(selected.data.status)})
          </h2>
          <div className="space-y-4 p-5">
            {formError ? (
              <p
                role="alert"
                className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-dark"
              >
                {formError}
              </p>
            ) : null}
            <p className="text-sm text-muted">
              {selected.data.propertyName} · Unit {selected.data.unitNumber} ·{" "}
              {selected.data.tenantName} ({selected.data.tenantEmail})
            </p>
            {canManage && selected.data.status === "Draft" && form ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="field">
                    <label htmlFor="doc-start" className="field-label">
                      Lease start
                    </label>
                    <input
                      id="doc-start"
                      type="datetime-local"
                      className="field-input"
                      value={form.startDateUtc}
                      onChange={(event) => setForm({ ...form, startDateUtc: event.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="doc-end" className="field-label">
                      Lease end
                    </label>
                    <input
                      id="doc-end"
                      type="datetime-local"
                      className="field-input"
                      value={form.endDateUtc}
                      onChange={(event) => setForm({ ...form, endDateUtc: event.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="doc-rent" className="field-label">
                      Monthly rent
                    </label>
                    <input
                      id="doc-rent"
                      type="number"
                      min={0}
                      step="0.01"
                      className="field-input"
                      value={form.monthlyRent}
                      onChange={(event) => setForm({ ...form, monthlyRent: event.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="doc-deposit" className="field-label">
                      Security deposit
                    </label>
                    <input
                      id="doc-deposit"
                      type="number"
                      min={0}
                      step="0.01"
                      className="field-input"
                      value={form.securityDeposit}
                      onChange={(event) =>
                        setForm({ ...form, securityDeposit: event.target.value })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="doc-due-day" className="field-label">
                      Rent due day (1–28)
                    </label>
                    <input
                      id="doc-due-day"
                      type="number"
                      min={1}
                      max={28}
                      className="field-input"
                      value={form.paymentDueDay}
                      onChange={(event) => setForm({ ...form, paymentDueDay: event.target.value })}
                    />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="doc-terms" className="field-label">
                    Terms
                  </label>
                  <textarea
                    id="doc-terms"
                    className="field-input min-h-40"
                    value={form.termsText}
                    onChange={(event) => setForm({ ...form, termsText: event.target.value })}
                  />
                </div>
                <RoleGate allow={["Admin", "Manager"]}>
                  <div className="flex flex-wrap items-end gap-3">
                    <Button disabled={updateState.isLoading} onClick={() => void saveDraft()}>
                      {updateState.isLoading ? "Saving..." : "Save draft"}
                    </Button>
                    <div className="field min-w-52">
                      <label htmlFor="doc-manager-signer" className="field-label">
                        Manager signature (typed name)
                      </label>
                      <input
                        id="doc-manager-signer"
                        className="field-input"
                        value={signerName}
                        onChange={(event) => setSignerName(event.target.value)}
                      />
                    </div>
                    <Button
                      variant="secondary"
                      disabled={issueState.isLoading}
                      onClick={() => void issue()}
                    >
                      {issueState.isLoading ? "Issuing..." : "Sign & issue to tenant"}
                    </Button>
                  </div>
                </RoleGate>
              </>
            ) : (
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted">Term</dt>
                  <dd>
                    {formatUtcDate(selected.data.startDateUtc)} to{" "}
                    {formatUtcDate(selected.data.endDateUtc)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Monthly rent</dt>
                  <dd>{formatCurrency(selected.data.monthlyRent)}</dd>
                </div>
                <div>
                  <dt className="text-muted">Security deposit</dt>
                  <dd>{formatCurrency(selected.data.securityDeposit)}</dd>
                </div>
                <div>
                  <dt className="text-muted">Rent due day</dt>
                  <dd>Day {selected.data.paymentDueDay}</dd>
                </div>
                <div>
                  <dt className="text-muted">Manager signature</dt>
                  <dd>
                    {selected.data.managerSignerName
                      ? `${selected.data.managerSignerName} · ${formatUtcDate(selected.data.managerSignedAtUtc)}`
                      : "Pending"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Tenant signature</dt>
                  <dd>
                    {selected.data.tenantSignerName
                      ? `${selected.data.tenantSignerName} · ${formatUtcDate(selected.data.tenantSignedAtUtc)}`
                      : "Pending"}
                  </dd>
                </div>
              </dl>
            )}
            <p className="text-xs text-muted">
              Content SHA-256: {selected.data.contentSha256} · Created by {selected.data.createdBy}{" "}
              on {formatUtcDate(selected.data.createdAtUtc)}
            </p>
          </div>
        </section>
      ) : null}
    </div>
  );
}
