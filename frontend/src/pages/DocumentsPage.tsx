import { useState } from "react";
import { Check } from "lucide-react";
import Button from "../components/ui/Button";
import UserAvatar from "../components/ui/UserAvatar";
import DataTable, { type DataTableColumn } from "../components/ui/DataTable";
import FilterBar, { FilterSelect, type ActiveFilterChip } from "../components/ui/FilterBar";
import FormSheet from "../components/ui/FormSheet";
import PageToolbar from "../components/ui/PageToolbar";
import { Badge } from "../components/ui/badge";
import { Skeleton } from "../components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../components/ui/alert-dialog";
import RoleGate from "../features/auth/RoleGate";
import { useAppSelector } from "../app/hooks";
import useAuthHttp from "../hooks/useAuthHttp";
import useListState from "../hooks/useListState";
import { cn } from "../lib/utils";
import { getErrorMessage } from "../lib/errors";
import { formatCurrency } from "../lib/currency";
import { formatUtcDate } from "../lib/dates";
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

type DocumentFilterState = {
  status?: string;
  propertyId?: number;
};

const defaultFilters: DocumentFilterState = { status: undefined, propertyId: undefined };
const defaultSort = { sortBy: "createdAtUtc", sortDir: "desc" } as const;
const pageSize = 20;

type StatusMeta = {
  label: string;
  filterLabel: string;
  variant: "secondary" | "warning" | "success" | "destructive";
};

const statusMeta: Record<string, StatusMeta> = {
  Draft: { label: "Draft", filterLabel: "Draft", variant: "secondary" },
  PendingSignature: {
    label: "Issued",
    filterLabel: "Issued",
    variant: "warning",
  },
  Signed: { label: "Signed", filterLabel: "Signed", variant: "success" },
  Expired: { label: "Expired", filterLabel: "Expired", variant: "destructive" },
  Void: { label: "Voided", filterLabel: "Voided", variant: "secondary" },
};

const statusOptions = [
  { value: "Draft", label: "Draft" },
  { value: "PendingSignature", label: "Issued" },
  { value: "Signed", label: "Signed" },
  { value: "Expired", label: "Expired" },
  { value: "Void", label: "Voided" },
];

function documentStatusLabel(status: string): string {
  return statusMeta[status]?.label ?? status;
}

function statusBadgeVariant(status: string): StatusMeta["variant"] {
  return statusMeta[status]?.variant ?? "secondary";
}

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

function LifecycleStepper({ agreement }: { agreement: LeaseAgreement }) {
  const status = agreement.status;
  const isTerminal = status === "Void" || status === "Expired";
  const activeIndex =
    status === "Draft"
      ? 0
      : status === "PendingSignature"
        ? 1
        : status === "Signed"
          ? 2
          : isTerminal
            ? 3
            : agreement.issuedAtUtc
              ? 1
              : 0;

  const steps = [
    { key: "Draft", label: "Draft", hint: "Prepared from lease terms" },
    { key: "Issued", label: "Issued", hint: "Awaiting tenant signature" },
    { key: "Signed", label: "Signed", hint: "Fully executed" },
    ...(isTerminal
      ? [
          {
            key: "Terminal",
            label: status === "Void" ? "Voided" : "Expired",
            hint: status === "Void" ? "Agreement withdrawn" : "Ended before signing",
          },
        ]
      : []),
  ];

  return (
    <section aria-label="Agreement lifecycle" className="space-y-2">
      <ol className={cn("grid gap-2", isTerminal ? "sm:grid-cols-4" : "sm:grid-cols-3")}>
        {steps.map((step, index) => {
          const isComplete =
            step.key === "Draft"
              ? status !== "Draft"
              : step.key === "Issued"
                ? Boolean(agreement.issuedAtUtc) && status !== "PendingSignature"
                : step.key === "Signed"
                  ? Boolean(agreement.tenantSignedAtUtc)
                  : false;
          const isCurrent = index === activeIndex && !isComplete;
          const isStopped = isCurrent && isTerminal;
          return (
            <li
              key={step.key}
              aria-current={isCurrent ? "step" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg border px-3 py-2.5",
                isComplete && "border-success-line bg-success-soft/70",
                isCurrent && !isStopped && "border-brand bg-brand-soft",
                isStopped && "border-danger-line bg-danger-soft",
                !isComplete && !isCurrent && "border-line bg-surface-muted/60",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-semibold",
                  isComplete && "bg-success-soft text-success-dark",
                  isCurrent && !isStopped && "bg-brand text-white",
                  isStopped && "bg-danger-soft text-danger-dark",
                  !isComplete && !isCurrent && "bg-surface-muted text-muted",
                )}
              >
                {isComplete ? <Check className="h-4 w-4" /> : index + 1}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-ink">{step.label}</span>
                <span className="block text-xs text-muted">{step.hint}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {isTerminal ? (
        <p
          role="status"
          className={cn(
            "rounded-lg px-3 py-2 text-xs",
            status === "Void"
              ? "bg-surface-muted text-ink-soft"
              : "bg-danger-soft text-danger-dark",
          )}
        >
          {status === "Void"
            ? `Voided${agreement.voidReason ? ` — ${agreement.voidReason}` : ""}${
                agreement.voidedAtUtc ? ` on ${formatUtcDate(agreement.voidedAtUtc)}` : ""
              }.`
            : `Expired${
                agreement.expiresAtUtc ? ` on ${formatUtcDate(agreement.expiresAtUtc)}` : ""
              } before the tenant signed.`}
        </p>
      ) : null}
    </section>
  );
}

export default function DocumentsPage() {
  const role = useAppSelector((state) => state.auth.user?.role);
  const canManage = role === "Admin" || role === "Manager";
  const currentUsername = useAppSelector((state) => state.auth.user?.username ?? "");
  const http = useAuthHttp();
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
  } = useListState<DocumentFilterState>({
    pageSize,
    ...defaultSort,
    filters: defaultFilters,
  });

  const [createOpen, setCreateOpen] = useState(false);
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

  const documents = useListDocumentsQuery(listParams);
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

  const closeDetail = () => {
    setSelectedId(null);
    setFormError(null);
    setForm(null);
  };

  const openCreate = () => {
    setCreateOpen(true);
    setLeaseId("");
    setCreateDueDay("1");
    createState.reset();
  };

  const closeCreate = () => {
    setCreateOpen(false);
    setLeaseId("");
    setCreateDueDay("1");
    createState.reset();
  };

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

  const create = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!leaseId) return;
    setNotice(null);
    try {
      const created = await createDocument({
        leaseId: Number(leaseId),
        paymentDueDay: Number(createDueDay) || 1,
      }).unwrap();
      setCreateOpen(false);
      setLeaseId("");
      setCreateDueDay("1");
      openAgreement(created);
      setNotice("Draft agreement generated from the lease terms.");
    } catch {
      // Mutation state renders the error inside the create sheet.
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
      // Mutation state renders the error inside the alert dialog.
    }
  };

  const closeVoidDialog = () => {
    setVoidingId(null);
    setVoidReason("");
    voidState.reset();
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

  const statusLabelFor = (status?: string) =>
    status ? (statusMeta[status]?.filterLabel ?? status) : "";
  const propertyNameFor = (propertyId?: number) =>
    propertyId !== undefined
      ? (properties.data?.items.find((property) => property.id === propertyId)?.name ??
        `#${propertyId}`)
      : "";

  const activeFilters: ActiveFilterChip[] = [];
  if (filters.status) {
    activeFilters.push({
      key: "status",
      label: "Status",
      value: statusLabelFor(filters.status),
      onRemove: () => applyFilters({ filters: { status: undefined } }),
    });
  }
  if (filters.propertyId !== undefined) {
    activeFilters.push({
      key: "propertyId",
      label: "Property",
      value: propertyNameFor(filters.propertyId),
      onRemove: () => applyFilters({ filters: { propertyId: undefined } }),
    });
  }

  const clearAll = () => clearFilters();

  const items = documents.data?.items ?? [];
  const detailOpen = selectedId !== null;
  const detailError = updateState.error ?? issueState.error ?? null;
  const pageError = renewState.error ?? null;

  const columns: DataTableColumn<LeaseAgreement>[] = [
    {
      id: "agreement",
      header: "Agreement",
      cell: (agreement) => (
        <div className="min-w-0">
          <p className="font-medium text-ink">
            #{agreement.id}{" "}
            <span className="text-xs font-normal text-muted">v{agreement.version}</span>
          </p>
          <p className="text-xs text-muted">
            {agreement.propertyName} · Unit {agreement.unitNumber}
          </p>
        </div>
      ),
    },
    {
      id: "tenant",
      header: "Tenant",
      cell: (agreement) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <UserAvatar name={agreement.tenantName} seed={agreement.tenantEmail} size="sm" />
          <div className="min-w-0">
            <span className="block font-medium text-ink">{agreement.tenantName}</span>
            <span className="block text-xs break-all text-muted">{agreement.tenantEmail}</span>
          </div>
        </div>
      ),
    },
    {
      id: "status",
      header: "Status",
      sortable: true,
      sortKey: "status",
      cell: (agreement) => (
        <Badge variant={statusBadgeVariant(agreement.status)}>
          {documentStatusLabel(agreement.status)}
        </Badge>
      ),
    },
    {
      id: "rent",
      header: "Rent",
      hideOnMobile: true,
      cell: (agreement) => formatCurrency(agreement.monthlyRent),
    },
    {
      id: "created",
      header: "Created",
      sortable: true,
      sortKey: "createdAtUtc",
      hideOnMobile: true,
      cell: (agreement) => formatUtcDate(agreement.createdAtUtc),
    },
    {
      id: "actions",
      header: "Actions",
      align: "right",
      cell: (agreement) => (
        <div className="flex flex-wrap justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Download PDF agreement ${agreement.id}`}
            onClick={() => void openPdf(agreement.id, "download")}
          >
            Download PDF
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Preview agreement ${agreement.id} PDF`}
            onClick={() => void openPdf(agreement.id, "preview")}
          >
            Preview
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Open agreement ${agreement.id}`}
            onClick={() => openAgreement(agreement)}
          >
            Open
          </Button>
          <RoleGate allow={["Admin", "Manager"]}>
            {agreement.status === "Signed" || agreement.status === "Expired" ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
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
                variant="ghost"
                size="sm"
                className="text-danger hover:bg-danger-soft"
                aria-label={`Void agreement ${agreement.id}`}
                onClick={() => {
                  setVoidingId(agreement.id);
                  setVoidReason("");
                  voidState.reset();
                }}
              >
                Void
              </Button>
            ) : null}
          </RoleGate>
        </div>
      ),
    },
  ];

  return (
    <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
      <PageToolbar
        title="Documents"
        addLabel={canManage ? "Agreement" : undefined}
        onAdd={canManage ? openCreate : undefined}
      />
      <p className="-mt-4 mb-6 text-sm text-muted">
        Lease agreements are generated in the application from built-in templates — no uploads.
        Drafts can be edited, issued for tenant signature, renewed, or voided.
      </p>

      <FilterBar
        searchValue={search}
        onSearchChange={(value) => applyFilters({ search: value })}
        searchPlaceholder="Property, unit, tenant name or email"
        searchInputId="document-search"
        activeFilters={activeFilters}
        onClearAll={clearAll}
      >
        <FilterSelect
          label="Status"
          value={filters.status ?? "all"}
          onValueChange={(value) =>
            applyFilters({ filters: { status: value === "all" ? undefined : value } })
          }
          options={statusOptions}
          allLabel="All statuses"
        />
        <FilterSelect
          label="Property"
          value={filters.propertyId !== undefined ? String(filters.propertyId) : "all"}
          onValueChange={(value) =>
            applyFilters({
              filters: { propertyId: value === "all" ? undefined : Number(value) },
            })
          }
          options={(properties.data?.items ?? []).map((property) => ({
            value: String(property.id),
            label: property.name,
          }))}
          allLabel="All properties"
          disabled={properties.isLoading}
        />
      </FilterBar>

      {notice && !detailOpen ? (
        <p
          role="status"
          className="mb-4 rounded-lg bg-success-soft px-3 py-2 text-sm text-success-dark"
        >
          {notice}
        </p>
      ) : null}
      {pageError ? (
        <p
          role="alert"
          className="mb-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-dark"
        >
          {getErrorMessage(pageError, "The document action failed.")}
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

      <DataTable
        title="Agreements List"
        tableLabel="Agreements"
        columns={columns}
        data={items}
        sort={{ sortBy, sortDir }}
        onSortChange={(next) => applyFilters(next)}
        isLoading={documents.isLoading}
        isError={documents.isError}
        errorMessage={getErrorMessage(documents.error, "Documents could not be loaded.")}
        onRetry={() => void documents.refetch()}
        emptyTitle="No agreements match these filters."
        emptyDescription={
          search || activeFilters.length > 0
            ? "Try different filters or clear them to see every agreement."
            : "Generate an agreement from a lease to get started."
        }
        emptyActionLabel={canManage ? "Generate agreement" : undefined}
        onEmptyAction={canManage ? openCreate : undefined}
      />

      <PaginationControls
        page={page}
        pageSize={documents.data?.pageSize ?? listParams.pageSize ?? pageSize}
        total={documents.data?.total ?? 0}
        onPageChange={setPage}
      />

      {canManage ? (
        <FormSheet
          open={createOpen}
          title="Generate agreement from a lease"
          description="Create a draft lease agreement from an active lease."
          onClose={closeCreate}
        >
          <form onSubmit={(event) => void create(event)} className="space-y-4">
            <div className="field">
              <label htmlFor="document-lease" className="field-label">
                Lease
              </label>
              <select
                id="document-lease"
                className="field-input"
                value={leaseId}
                onChange={(event) => setLeaseId(event.target.value)}
                disabled={leases.isLoading || (leases.data?.items.length ?? 0) === 0}
                required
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
            {createState.error ? (
              <p
                role="alert"
                className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-dark"
              >
                {getErrorMessage(createState.error, "The agreement could not be generated.")}
              </p>
            ) : null}
            <div className="form-actions">
              <Button variant="secondary" type="button" onClick={closeCreate}>
                Cancel
              </Button>
              <Button disabled={createState.isLoading || !leaseId} type="submit">
                {createState.isLoading ? "Generating..." : "Generate draft"}
              </Button>
            </div>
          </form>
        </FormSheet>
      ) : null}

      <FormSheet
        open={detailOpen}
        title={
          selected.data
            ? `Agreement #${selected.data.id} — version ${selected.data.version} (${documentStatusLabel(
                selected.data.status,
              )})`
            : `Agreement #${selectedId ?? ""}`
        }
        description="Agreement details, lifecycle, and preview controls."
        onClose={closeDetail}
        wide
      >
        {selected.isLoading ? (
          <div className="space-y-3" aria-label="Loading agreement">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : null}
        {selected.isError ? (
          <div role="alert" className="space-y-3 text-sm text-danger">
            <p>{getErrorMessage(selected.error, "Agreement could not be loaded.")}</p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void selected.refetch()}
            >
              Retry loading
            </Button>
          </div>
        ) : null}
        {selected.data ? (
          <div className="space-y-4">
            <LifecycleStepper agreement={selected.data} />
            {notice ? (
              <p
                role="status"
                className="rounded-lg bg-success-soft px-3 py-2 text-sm text-success-dark"
              >
                {notice}
              </p>
            ) : null}
            {formError ? (
              <p
                role="alert"
                className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-dark"
              >
                {formError}
              </p>
            ) : null}
            {detailError ? (
              <p
                role="alert"
                className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-dark"
              >
                {getErrorMessage(detailError, "The document action failed.")}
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
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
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
                      ? `${selected.data.managerSignerName} · ${formatUtcDate(
                          selected.data.managerSignedAtUtc,
                        )}`
                      : "Pending"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Tenant signature</dt>
                  <dd>
                    {selected.data.tenantSignerName
                      ? `${selected.data.tenantSignerName} · ${formatUtcDate(
                          selected.data.tenantSignedAtUtc,
                        )}`
                      : "Pending"}
                  </dd>
                </div>
              </dl>
            )}
            <p className="text-xs break-all text-muted">
              Content SHA-256: {selected.data.contentSha256} · Created by {selected.data.createdBy}{" "}
              on {formatUtcDate(selected.data.createdAtUtc)}
            </p>
          </div>
        ) : null}
      </FormSheet>

      <AlertDialog
        open={voidingId !== null}
        onOpenChange={(open) => {
          if (!open) closeVoidDialog();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Void agreement #{voidingId}</AlertDialogTitle>
            <AlertDialogDescription>
              Voiding an agreement is permanent and cannot be undone. Provide a reason for the audit
              trail.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="field">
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
          {voidState.error ? (
            <p role="alert" className="text-sm text-danger-dark">
              {getErrorMessage(voidState.error, "The agreement could not be voided.")}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={voidState.isLoading || voidReason.trim().length < 3}
              onClick={(event) => {
                event.preventDefault();
                void confirmVoid();
              }}
            >
              Confirm void
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
