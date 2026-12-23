import { useCallback, useMemo, useState } from "react";
import { Check } from "lucide-react";
import PaymentReceiptModal from "../components/payments/PaymentReceiptModal";
import MaintenanceAttachments from "../components/maintenance/MaintenanceAttachments";
import { Badge } from "../components/ui/badge";
import Button from "../components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "../components/ui/sheet";
import { Skeleton } from "../components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import UserAvatar from "../components/ui/UserAvatar";
import useAuthHttp from "../hooks/useAuthHttp";
import { formatCurrency } from "../lib/currency";
import { formatUtcDate } from "../lib/dates";
import { getErrorMessage } from "../lib/errors";
import {
  agreementStatusLabel,
  leaseTenantRoleLabel,
  maintenancePriorityLabel,
  maintenanceStatusLabel,
  paymentMethodLabel,
} from "../lib/labels";
import { cn } from "../lib/utils";
import {
  useCreateTenantMaintenanceMutation,
  useDeleteTenantMaintenanceAttachmentMutation,
  useGetTenantAgreementsQuery,
  useGetTenantLeasesQuery,
  useGetTenantMaintenanceQuery,
  useGetTenantPaymentsQuery,
  useGetTenantProfileQuery,
  useGetTenantRentSummaryQuery,
  useListTenantMaintenanceAttachmentsQuery,
  useSignTenantAgreementMutation,
  useUpdateTenantProfileMutation,
  useUploadTenantMaintenanceAttachmentMutation,
} from "../services/endpoints/tenantPortalApi";
import type { TenantMaintenance, TenantPayment } from "../services/endpoints/tenantPortalApi";
import type { LeaseAgreement } from "../services/endpoints/documentsApi";
import PaginationControls from "./PaginationControls";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_PHOTOS = 5;
const ACCEPTED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

function TenantRequestAttachments({ requestId }: { requestId: number }) {
  const http = useAuthHttp();
  const {
    data: attachments = [],
    isLoading,
    isError,
  } = useListTenantMaintenanceAttachmentsQuery(requestId);
  const [upload, uploadState] = useUploadTenantMaintenanceAttachmentMutation();
  const [remove] = useDeleteTenantMaintenanceAttachmentMutation();

  const loadPreview = useCallback(
    async (attachmentId: number) => {
      const response = await http<Blob>({
        url: `/tenant-portal/maintenance/${requestId}/attachments/${attachmentId}`,
        responseType: "blob",
      });
      return response.data;
    },
    [http, requestId],
  );

  return (
    <MaintenanceAttachments
      attachments={attachments}
      loadPreview={loadPreview}
      onUpload={(file) => upload({ id: requestId, file }).unwrap()}
      onDelete={(attachmentId) => remove({ id: requestId, attachmentId }).unwrap()}
      isLoading={isLoading}
      isError={isError}
      uploading={uploadState.isLoading}
    />
  );
}

const maintenanceSteps = ["Submitted", "In progress", "Resolved"] as const;
const closedMaintenanceSteps = ["Submitted", "In progress", "Closed"] as const;

function maintenanceStepIndex(status: number): number {
  if (status >= 4) return 2;
  if (status >= 2) return 1;
  return 0;
}

function maintenanceBadgeVariant(status: number): "success" | "warning" | "secondary" {
  if (status === 5) return "secondary";
  if (status >= 4) return "success";
  if (status >= 2) return "warning";
  return "secondary";
}

function agreementBadgeVariant(
  status: string,
): "success" | "warning" | "destructive" | "secondary" {
  if (status === "Signed") return "success";
  if (status === "PendingSignature") return "warning";
  if (status === "Void" || status === "Voided") return "destructive";
  return "secondary";
}

function leaseCountdownLabel(endDateUtc: string): string {
  const end = new Date(endDateUtc).getTime();
  if (Number.isNaN(end)) return "Lease end date unavailable";
  const days = Math.ceil((end - Date.now()) / DAY_MS);
  if (days < 0) return "Lease term has ended";
  if (days === 0) return "Lease ends today";
  return `${days} day${days === 1 ? "" : "s"} remaining in your lease`;
}

function maintenanceStepTimestamp(
  request: TenantMaintenance,
  index: number,
  current: number,
): string {
  if (index === 0) return formatUtcDate(request.createdAtUtc, "Unavailable");
  if (index > current) return "Pending";
  if (index < current) return "Completed";
  if (request.updatedAtUtc) return formatUtcDate(request.updatedAtUtc, "Unavailable");
  if (index === 1) return "In progress";
  return "Completed";
}

function MaintenanceProgress({ request }: { request: TenantMaintenance }) {
  const current = maintenanceStepIndex(request.status);
  const steps = request.status === 5 ? closedMaintenanceSteps : maintenanceSteps;

  return (
    <ol className="mt-4 grid grid-cols-3 gap-2" aria-label={`Progress for ${request.title}`}>
      {steps.map((step, index) => {
        const complete = index < current;
        const isCurrent = index === current;
        return (
          <li key={step} className="min-w-0" aria-current={isCurrent ? "step" : undefined}>
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold",
                  complete || isCurrent
                    ? "border-brand bg-brand text-white"
                    : "border-line bg-surface text-muted",
                )}
              >
                {complete ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <span aria-hidden="true">{index + 1}</span>
                )}
              </span>
              {index < steps.length - 1 ? (
                <span
                  aria-hidden="true"
                  className={cn("h-0.5 w-full rounded-full", complete ? "bg-brand" : "bg-line")}
                />
              ) : null}
            </div>
            <p
              className={cn(
                "mt-1 truncate text-xs font-medium",
                isCurrent ? "text-ink" : complete ? "text-ink-soft" : "text-muted",
              )}
            >
              {step}
            </p>
            <p className="truncate text-[11px] text-muted">
              {maintenanceStepTimestamp(request, index, current)}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

function paymentStatus(payment: TenantPayment): {
  label: string;
  variant: "success" | "warning";
} {
  return payment.amount < 0
    ? { label: "Refund", variant: "warning" }
    : { label: "Paid", variant: "success" };
}

export default function TenantPortalPage() {
  const [paymentsPage, setPaymentsPage] = useState(1);
  const [receiptPayment, setReceiptPayment] = useState<TenantPayment | null>(null);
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
  const [uploadTenantAttachment] = useUploadTenantMaintenanceAttachmentMutation();

  const [agreementDialogOpen, setAgreementDialogOpen] = useState(false);
  const [selectedAgreementId, setSelectedAgreementId] = useState<number | null>(null);
  const [signerNameEdit, setSignerNameEdit] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [agreementNotice, setAgreementNotice] = useState<string | null>(null);
  const [agreementPdfError, setAgreementPdfError] = useState<string | null>(null);

  const [phoneEdit, setPhoneEdit] = useState<string | null>(null);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  const [maintenanceOpen, setMaintenanceOpen] = useState(false);
  const [unitEdit, setUnitEdit] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [maintenanceNotice, setMaintenanceNotice] = useState<string | null>(null);
  const [pendingPhotos, setPendingPhotos] = useState<File[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [savingRequest, setSavingRequest] = useState(false);
  const [openPhotoIds, setOpenPhotoIds] = useState<Set<number>>(() => new Set());

  const activeLeases = useMemo(
    () => (leases.data ?? []).filter((lease) => lease.isActive),
    [leases.data],
  );
  const activeLease = activeLeases[0];

  const activeRentSummary = activeLease
    ? (rent.data ?? []).find((summary) => summary.leaseId === activeLease.id)
    : undefined;
  const totalBalanceDue = useMemo(
    () =>
      (rent.data ?? []).reduce(
        (sum, summary) => sum + (summary.isComplete ? summary.balanceDue : 0),
        0,
      ),
    [rent.data],
  );
  // Sum every lease so the hero matches multi-lease tenants.
  const amountDue = totalBalanceDue;
  const balanceIncomplete = Boolean(activeRentSummary && !activeRentSummary.isComplete);
  const nextCharge = useMemo(() => {
    const charges = activeRentSummary?.charges ?? [];
    return charges
      .filter((charge) => charge.remaining > 0)
      .sort((a, b) => a.dueDateUtc.localeCompare(b.dueDateUtc))[0];
  }, [activeRentSummary]);
  const nextDueLabel = nextCharge
    ? formatUtcDate(nextCharge.dueDateUtc, "Unavailable")
    : amountDue > 0
      ? "Due now"
      : "Nothing scheduled";

  const pendingAgreement = (agreements.data?.items ?? []).find(
    (agreement) => agreement.status === "PendingSignature",
  );
  const heroAgreement = pendingAgreement ?? agreements.data?.items[0];
  const selectedAgreement =
    selectedAgreementId !== null
      ? (agreements.data?.items ?? []).find((agreement) => agreement.id === selectedAgreementId)
      : agreementDialogOpen
        ? heroAgreement
        : undefined;
  const profileName = profile.data
    ? `${profile.data.firstName} ${profile.data.lastName}`.trim()
    : "";
  const signerName = signerNameEdit ?? profileName;

  const phone = phoneEdit ?? profile.data?.phone ?? "";
  const unitId = unitEdit || (activeLease ? String(activeLease.unitId) : "");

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

  const openReceipt = (payment: TenantPayment) => {
    setReceiptPayment(payment);
  };

  const openAgreementDialog = (agreement?: LeaseAgreement) => {
    setAgreementPdfError(null);
    setSelectedAgreementId(agreement?.id ?? null);
    // Track the live profile name until the tenant edits it.
    setSignerNameEdit(null);
    setConsent(false);
    signState.reset();
    setAgreementDialogOpen(true);
  };

  const handleAgreementDialogOpenChange = (open: boolean) => {
    setAgreementDialogOpen(open);
    if (!open) {
      setConsent(false);
      setSignerNameEdit(null);
      signState.reset();
    }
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

  const submitSignature = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedAgreement || !signerName.trim() || !consent) return;
    setAgreementNotice(null);
    try {
      await signAgreement({
        id: selectedAgreement.id,
        signerName: signerName.trim(),
        consent,
      }).unwrap();
      setAgreementDialogOpen(false);
      setConsent(false);
      setAgreementNotice("Agreement signed. Thank you — a signed copy is available below.");
    } catch {
      // Mutation state renders the error in the dialog.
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

  const handleMaintenanceOpenChange = (open: boolean) => {
    setMaintenanceOpen(open);
    createState.reset();
    if (!open) {
      setPendingPhotos([]);
      setPhotoError(null);
    }
  };

  const submitMaintenance = async (event: React.FormEvent) => {
    event.preventDefault();
    setMaintenanceNotice(null);
    if (!unitId || !title.trim()) return;

    setSavingRequest(true);
    try {
      const created = await createMaintenance({
        unitId: Number(unitId),
        title: title.trim(),
        description: description.trim() || undefined,
      }).unwrap();

      let failedPhotos = 0;
      for (const file of pendingPhotos) {
        try {
          await uploadTenantAttachment({ id: created.id, file }).unwrap();
        } catch {
          failedPhotos += 1;
        }
      }

      setTitle("");
      setDescription("");
      handleMaintenanceOpenChange(false);
      setMaintenanceNotice(
        failedPhotos === 0
          ? "Maintenance request submitted."
          : `Maintenance request submitted, but ${failedPhotos} photo(s) could not be uploaded.`,
      );
    } catch {
      // Mutation state renders the error in the sheet.
    } finally {
      setSavingRequest(false);
    }
  };

  const addPendingPhotos = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setPhotoError(null);

    const accepted: File[] = [];
    for (const file of Array.from(files)) {
      if (!ACCEPTED_PHOTO_TYPES.includes(file.type)) {
        setPhotoError("Choose JPEG, PNG, or WebP images.");
        continue;
      }
      if (file.size > MAX_PHOTO_BYTES) {
        setPhotoError("Each photo must be 5 MB or smaller.");
        continue;
      }
      accepted.push(file);
    }

    const room = MAX_PHOTOS - pendingPhotos.length;
    if (accepted.length > room) {
      setPhotoError(`You can attach at most ${MAX_PHOTOS} photos.`);
    }
    setPendingPhotos((current) => [...current, ...accepted].slice(0, MAX_PHOTOS));
  };

  const togglePhotos = (requestId: number) =>
    setOpenPhotoIds((current) => {
      const next = new Set(current);
      if (next.has(requestId)) next.delete(requestId);
      else next.add(requestId);
      return next;
    });

  return (
    <div className="w-full space-y-4 px-4 py-6 sm:px-6 lg:px-8">
      <header>
        <h1 className="page-title">My tenant portal</h1>
        <p className="text-sm text-muted">
          View your lease and payment details, and contact staff about maintenance.
        </p>
      </header>

      <Card role="region" aria-labelledby="portal-hero-title" className="overflow-hidden">
        <CardHeader className="gap-4 bg-gradient-to-br from-brand-soft/60 via-card to-card sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-semibold tracking-wide text-brand-dark uppercase">
              Rent due
            </p>
            <CardTitle as="h2" id="portal-hero-title">
              {activeLease
                ? `${activeLease.propertyName} · Unit ${activeLease.unitNumber}`
                : "No active lease"}
            </CardTitle>
            <CardDescription>
              {activeLease
                ? leaseCountdownLabel(activeLease.endDateUtc)
                : "Rent details appear once a lease is linked to your account."}
            </CardDescription>
          </div>
          <div className="shrink-0 sm:text-right">
            {leases.isLoading || rent.isLoading ? (
              <Skeleton className="h-9 w-32 sm:ml-auto" />
            ) : (
              <p className="font-display text-3xl font-medium tracking-tight text-ink">
                {formatCurrency(amountDue)}
              </p>
            )}
            <div className="mt-2">
              {leases.isLoading || rent.isLoading ? (
                <Skeleton className="h-5 w-24 sm:ml-auto" />
              ) : balanceIncomplete ? (
                <Badge variant="warning">Balance incomplete</Badge>
              ) : amountDue > 0 ? (
                <Badge variant="warning">Payment due</Badge>
              ) : activeLease ? (
                <Badge variant="success">Paid in full</Badge>
              ) : (
                <Badge variant="secondary">No active balance</Badge>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 pt-5">
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div className="rounded-lg border border-line bg-surface-muted/40 p-3">
              <dt className="text-xs text-muted">Next due date</dt>
              <dd className="mt-0.5 font-medium text-ink">{nextDueLabel}</dd>
            </div>
            <div className="rounded-lg border border-line bg-surface-muted/40 p-3">
              <dt className="text-xs text-muted">Monthly rent</dt>
              <dd className="mt-0.5 font-medium text-ink">
                {activeLease
                  ? formatCurrency(activeLease.monthlyRent)
                  : activeRentSummary
                    ? formatCurrency(activeRentSummary.monthlyRent)
                    : "Unavailable"}
              </dd>
            </div>
            <div className="rounded-lg border border-line bg-surface-muted/40 p-3">
              <dt className="text-xs text-muted">Lease term</dt>
              <dd className="mt-0.5 font-medium text-ink">
                {activeLease
                  ? `${formatUtcDate(activeLease.startDateUtc, "Unavailable")} – ${formatUtcDate(activeLease.endDateUtc, "Unavailable")}`
                  : "No active lease"}
              </dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => handleMaintenanceOpenChange(true)}>
              Report Issue
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => openAgreementDialog(heroAgreement)}
            >
              View Lease Agreement
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card role="region" aria-labelledby="portal-profile-title">
        <CardHeader>
          <CardTitle as="h2" id="portal-profile-title">
            My profile
          </CardTitle>
          <CardDescription>Keep your contact details up to date.</CardDescription>
        </CardHeader>
        <CardContent>
          {profile.isLoading ? <p className="text-sm text-muted">Loading profile...</p> : null}
          {profile.isError ? (
            <p role="alert" className="text-sm text-danger-dark">
              {getErrorMessage(profile.error, "Profile could not be loaded.")}
            </p>
          ) : null}
          {profile.data ? (
            <form onSubmit={savePhone} className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold tracking-wide text-muted uppercase">Name</p>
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
                <p className="text-xs font-semibold tracking-wide text-muted uppercase">Email</p>
                <p className="font-medium break-all">{profile.data.email}</p>
              </div>
              <div>
                <p className="text-xs font-semibold tracking-wide text-muted uppercase">Account</p>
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
        </CardContent>
      </Card>

      <Card role="region" aria-labelledby="portal-lease-title">
        <CardHeader>
          <CardTitle as="h2" id="portal-lease-title">
            My lease
          </CardTitle>
          <CardDescription>Your current and past lease terms.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {leases.isLoading ? <p className="text-sm text-muted">Loading lease...</p> : null}
          {leases.isError ? (
            <p role="alert" className="text-sm text-danger-dark">
              {getErrorMessage(leases.error, "Lease details could not be loaded.")}
            </p>
          ) : null}
          {leases.data?.length === 0 ? (
            <p className="text-sm text-muted">No lease is currently linked to your account.</p>
          ) : null}
          {(leases.data ?? []).map((lease) => (
            <article key={lease.id} className="rounded-lg border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">
                  {lease.propertyName} &middot; Unit {lease.unitNumber}
                </h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  {lease.role ? (
                    <Badge variant="outline">{leaseTenantRoleLabel(lease.role)}</Badge>
                  ) : null}
                  <Badge variant={lease.isActive ? "success" : "secondary"}>
                    {lease.isActive ? "Active" : "Not active"}
                  </Badge>
                </div>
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
                {(lease.tenants?.length ?? 0) > 1 ? (
                  <div className="sm:col-span-2">
                    <dt className="text-muted">Co-tenants</dt>
                    <dd className="mt-1 flex flex-wrap gap-1.5">
                      {lease.tenants!.map((t) => (
                        <Badge key={t.tenantId} variant="secondary">
                          {t.tenantName ?? `Tenant #${t.tenantId}`} ({leaseTenantRoleLabel(t.role)})
                        </Badge>
                      ))}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </article>
          ))}
        </CardContent>
      </Card>

      <Card role="region" aria-labelledby="portal-balance-title">
        <CardHeader>
          <CardTitle as="h2" id="portal-balance-title">
            Rent balance
          </CardTitle>
          <CardDescription>Accrued rent, payments, and what is still due.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {rent.isLoading ? <p className="text-sm text-muted">Loading balance...</p> : null}
          {rent.isError ? (
            <p role="alert" className="text-sm text-danger-dark">
              {getErrorMessage(rent.error, "Rent balance could not be loaded.")}
            </p>
          ) : null}
          {rent.data?.length === 0 ? (
            <p className="text-sm text-muted">No rent balance is available for your account.</p>
          ) : null}
          {(rent.data ?? []).map((summary) => (
            <article key={summary.leaseId} className="rounded-lg border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">Unit {summary.unitNumber}</h3>
                <Badge variant={summary.isComplete ? "success" : "warning"}>
                  {summary.isComplete ? "Calculated" : "Incomplete"}
                </Badge>
              </div>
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
        </CardContent>
      </Card>

      <Card role="region" aria-labelledby="portal-payments-title">
        <CardHeader>
          <CardTitle as="h2" id="portal-payments-title">
            Payment history
          </CardTitle>
          <CardDescription>Recorded payments and printable receipts.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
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
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead className="hidden sm:table-cell">Unit</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden md:table-cell">Method</TableHead>
                  <TableHead className="hidden lg:table-cell">Reference</TableHead>
                  <TableHead className="text-right">Receipt</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.data.items.map((payment) => {
                  const status = paymentStatus(payment);
                  return (
                    <TableRow key={payment.id}>
                      <TableCell className="whitespace-nowrap font-medium text-ink">
                        {formatUtcDate(payment.paidOnUtc, "Unavailable")}
                        <span className="block text-xs font-normal text-muted sm:hidden">
                          Unit {payment.unitNumber} · {paymentMethodLabel(payment.method, "Other")}
                        </span>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">{payment.unitNumber}</TableCell>
                      <TableCell className="font-medium text-ink">
                        {formatCurrency(payment.amount)}
                      </TableCell>
                      <TableCell>
                        <Badge variant={status.variant}>{status.label}</Badge>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        {paymentMethodLabel(payment.method, "Other")}
                      </TableCell>
                      <TableCell className="hidden lg:table-cell">
                        {payment.reference || "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => openReceipt(payment)}
                        >
                          View Receipt
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : null}
          {payments.data && payments.data.total > payments.data.pageSize ? (
            <PaginationControls
              page={payments.data.page}
              pageSize={payments.data.pageSize}
              total={payments.data.total}
              onPageChange={setPaymentsPage}
            />
          ) : null}
        </CardContent>
      </Card>

      <Card role="region" aria-labelledby="portal-agreements-title">
        <CardHeader>
          <CardTitle as="h2" id="portal-agreements-title">
            Lease agreements
          </CardTitle>
          <CardDescription>
            Review, download, and electronically sign your agreements.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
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
          {agreementPdfError && !agreementDialogOpen ? (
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
                <Badge variant={agreementBadgeVariant(agreement.status)}>
                  {agreementStatusLabel(agreement.status)}
                </Badge>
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
                  size="sm"
                  aria-label={`Download PDF agreement ${agreement.id}`}
                  onClick={() => void downloadAgreementPdf(agreement.id)}
                >
                  Download PDF
                </Button>
                <Button
                  type="button"
                  size="sm"
                  aria-label={`${agreement.status === "PendingSignature" ? "Sign" : "Review"} agreement ${agreement.id}`}
                  onClick={() => openAgreementDialog(agreement)}
                >
                  {agreement.status === "PendingSignature" ? "Review & sign" : "Review agreement"}
                </Button>
              </div>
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
        </CardContent>
      </Card>

      <Card role="region" aria-labelledby="portal-maintenance-title">
        <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <CardTitle as="h2" id="portal-maintenance-title">
              Maintenance requests
            </CardTitle>
            <CardDescription>Track progress or report a new issue.</CardDescription>
          </div>
          <Button type="button" size="sm" onClick={() => handleMaintenanceOpenChange(true)}>
            New request
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {maintenance.isLoading ? <p className="text-sm text-muted">Loading requests...</p> : null}
          {maintenance.isError ? (
            <p role="alert" className="text-sm text-danger-dark">
              {getErrorMessage(maintenance.error, "Maintenance requests could not be loaded.")}
            </p>
          ) : null}
          {maintenance.data?.total === 0 ? (
            <p className="text-sm text-muted">You have no maintenance requests yet.</p>
          ) : null}
          {maintenanceNotice ? (
            <p role="status" className="text-sm text-success-dark">
              {maintenanceNotice}
            </p>
          ) : null}
          {(maintenance.data?.items ?? []).map((request) => (
            <article key={request.id} className="rounded-lg border border-line p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-semibold">{request.title}</h3>
                  <p className="mt-1 text-sm text-muted">
                    {request.propertyName}
                    {request.unitNumber ? ` · Unit ${request.unitNumber}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={maintenanceBadgeVariant(request.status)}>
                    {maintenanceStatusLabel(request.status)}
                  </Badge>
                  <Badge variant="secondary">{maintenancePriorityLabel(request.priority)}</Badge>
                </div>
              </div>
              {request.description ? (
                <p className="mt-2 text-sm text-ink-soft">{request.description}</p>
              ) : null}
              <MaintenanceProgress request={request} />
              <div className="mt-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-expanded={openPhotoIds.has(request.id)}
                  aria-controls={`request-photos-${request.id}`}
                  onClick={() => togglePhotos(request.id)}
                >
                  {openPhotoIds.has(request.id) ? "Hide photos" : "Photos"}
                </Button>
                {openPhotoIds.has(request.id) ? (
                  <div
                    id={`request-photos-${request.id}`}
                    className="mt-2 border-t border-line pt-3"
                  >
                    <TenantRequestAttachments requestId={request.id} />
                  </div>
                ) : null}
              </div>
            </article>
          ))}
          {maintenance.data && maintenance.data.total > maintenance.data.pageSize ? (
            <PaginationControls
              page={maintenance.data.page}
              pageSize={maintenance.data.pageSize}
              total={maintenance.data.total}
              onPageChange={setMaintenancePage}
            />
          ) : null}
        </CardContent>
      </Card>

      <Sheet open={maintenanceOpen} onOpenChange={handleMaintenanceOpenChange}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Report a maintenance issue</SheetTitle>
            <SheetDescription>
              Send a request for your unit. Property staff will follow up.
            </SheetDescription>
          </SheetHeader>
          <form onSubmit={submitMaintenance} className="flex flex-1 flex-col gap-3">
            {activeLeases.length === 0 ? (
              <p className="text-sm text-muted">
                A request can be submitted when you have an active lease.
              </p>
            ) : null}
            <div className="field">
              <label htmlFor="maintenance-unit" className="field-label">
                Unit
              </label>
              <select
                id="maintenance-unit"
                className="field-input"
                value={unitId}
                onChange={(event) => setUnitEdit(event.target.value)}
                disabled={activeLeases.length === 0}
              >
                {activeLeases.map((lease) => (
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
            <div className="field">
              <label htmlFor="maintenance-photos" className="field-label">
                Photos (optional)
              </label>
              <input
                id="maintenance-photos"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="field-input"
                disabled={savingRequest}
                onChange={(event) => {
                  addPendingPhotos(event.target.files);
                  event.target.value = "";
                }}
              />
              <p className="text-xs text-muted">
                Up to {MAX_PHOTOS} photos, 5 MB each (JPEG, PNG, WebP).
              </p>
              {photoError ? (
                <p role="alert" className="text-sm text-danger-dark">
                  {photoError}
                </p>
              ) : null}
              {pendingPhotos.length > 0 ? (
                <ul className="mt-2 space-y-1 text-sm">
                  {pendingPhotos.map((file, index) => (
                    <li
                      key={`${file.name}-${index}`}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="truncate">{file.name}</span>
                      <button
                        type="button"
                        className="text-danger disabled:opacity-50"
                        aria-label={`Remove ${file.name}`}
                        disabled={savingRequest}
                        onClick={() =>
                          setPendingPhotos((current) =>
                            current.filter((_, itemIndex) => itemIndex !== index),
                          )
                        }
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            {createState.isError ? (
              <p role="alert" className="text-sm text-danger-dark">
                {getErrorMessage(createState.error, "The request could not be submitted.")}
              </p>
            ) : null}
            <SheetFooter className="pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => handleMaintenanceOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                disabled={
                  createState.isLoading ||
                  savingRequest ||
                  activeLeases.length === 0 ||
                  !title.trim() ||
                  !unitId
                }
              >
                {createState.isLoading || savingRequest ? "Submitting..." : "Submit request"}
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      <Dialog open={agreementDialogOpen} onOpenChange={handleAgreementDialogOpenChange}>
        <DialogContent className="max-h-[90vh] w-[calc(100%-2rem)] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {selectedAgreement
                ? `Lease agreement · Unit ${selectedAgreement.unitNumber}`
                : "Lease agreement"}
            </DialogTitle>
            <DialogDescription>
              {selectedAgreement
                ? `Version ${selectedAgreement.version} · ${agreementStatusLabel(selectedAgreement.status)}`
                : agreements.isLoading
                  ? "Loading your lease agreement..."
                  : "No agreement has been issued for your account yet."}
            </DialogDescription>
          </DialogHeader>

          {!selectedAgreement && agreements.isLoading ? (
            <p className="text-sm text-muted">Loading agreement...</p>
          ) : null}

          {selectedAgreement ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <section
                aria-labelledby="agreement-document-title"
                className="space-y-3 rounded-lg border border-line bg-surface-muted/30 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 id="agreement-document-title" className="font-semibold text-ink">
                    Agreement document
                  </h3>
                  <Badge variant={agreementBadgeVariant(selectedAgreement.status)}>
                    {agreementStatusLabel(selectedAgreement.status)}
                  </Badge>
                </div>
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-muted">Property</dt>
                    <dd className="font-medium text-ink">{selectedAgreement.propertyName}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Unit</dt>
                    <dd className="font-medium text-ink">{selectedAgreement.unitNumber}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Term</dt>
                    <dd>
                      {formatUtcDate(selectedAgreement.startDateUtc, "Unavailable")} –{" "}
                      {formatUtcDate(selectedAgreement.endDateUtc, "Unavailable")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Monthly rent</dt>
                    <dd>{formatCurrency(selectedAgreement.monthlyRent)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Security deposit</dt>
                    <dd>{formatCurrency(selectedAgreement.securityDeposit)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Payment due day</dt>
                    <dd>{selectedAgreement.paymentDueDay}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Expires</dt>
                    <dd>{formatUtcDate(selectedAgreement.expiresAtUtc, "No expiry")}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Tenant</dt>
                    <dd className="break-all">{selectedAgreement.tenantEmail}</dd>
                  </div>
                </dl>
                <div>
                  <p className="text-xs font-semibold tracking-wide text-muted uppercase">
                    Terms summary
                  </p>
                  <p className="mt-1 max-h-40 overflow-y-auto text-sm whitespace-pre-line text-ink-soft">
                    {selectedAgreement.termsText}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void downloadAgreementPdf(selectedAgreement.id)}
                >
                  Download PDF
                </Button>
                {agreementPdfError ? (
                  <p role="alert" className="text-sm text-danger-dark">
                    {agreementPdfError}
                  </p>
                ) : null}
              </section>

              <section aria-labelledby="agreement-sign-title" className="space-y-3">
                <h3 id="agreement-sign-title" className="font-semibold text-ink">
                  {selectedAgreement.status === "PendingSignature"
                    ? "Review & sign"
                    : "Signature details"}
                </h3>
                {selectedAgreement.status === "PendingSignature" ? (
                  <form onSubmit={submitSignature} className="space-y-3">
                    <div className="field">
                      <label htmlFor="agreement-signer-name" className="field-label">
                        Type your full name to sign
                      </label>
                      <input
                        id="agreement-signer-name"
                        className="field-input"
                        value={signerName}
                        onChange={(event) => setSignerNameEdit(event.target.value)}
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
                        {selectedAgreement.version}) and that this electronic signature represents
                        my consent.
                      </span>
                    </label>
                    {signState.isError ? (
                      <p role="alert" className="text-sm text-danger-dark">
                        {getErrorMessage(signState.error, "The agreement could not be signed.")}
                      </p>
                    ) : null}
                    <Button
                      disabled={signState.isLoading || !signerName.trim() || !consent}
                      className="w-full sm:w-auto"
                    >
                      {signState.isLoading ? "Signing..." : "Sign electronically"}
                    </Button>
                  </form>
                ) : (
                  <dl className="space-y-3 rounded-lg border border-line p-4 text-sm">
                    <div>
                      <dt className="text-muted">Status</dt>
                      <dd>
                        <Badge variant={agreementBadgeVariant(selectedAgreement.status)}>
                          {agreementStatusLabel(selectedAgreement.status)}
                        </Badge>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">Signed by tenant</dt>
                      <dd>
                        {selectedAgreement.tenantSignerName ?? "Not signed yet"}
                        {selectedAgreement.tenantSignedAtUtc
                          ? ` · ${formatUtcDate(selectedAgreement.tenantSignedAtUtc, "Unavailable")}`
                          : ""}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">Manager signature</dt>
                      <dd>
                        {selectedAgreement.managerSignerName ?? "Pending"}
                        {selectedAgreement.managerSignedAtUtc
                          ? ` · ${formatUtcDate(selectedAgreement.managerSignedAtUtc, "Unavailable")}`
                          : ""}
                      </dd>
                    </div>
                    {selectedAgreement.voidReason ? (
                      <div>
                        <dt className="text-muted">Void reason</dt>
                        <dd>{selectedAgreement.voidReason}</dd>
                      </div>
                    ) : null}
                  </dl>
                )}
              </section>
            </div>
          ) : !agreements.isLoading ? (
            <div className="space-y-3">
              <p className="text-sm text-muted">
                No lease agreement has been issued yet. Here is your current lease summary:
              </p>
              {activeLease ? (
                <dl className="grid gap-3 rounded-lg border border-line p-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-muted">Property</dt>
                    <dd className="font-medium text-ink">
                      {activeLease.propertyName} · Unit {activeLease.unitNumber}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Term</dt>
                    <dd>
                      {formatUtcDate(activeLease.startDateUtc, "Unavailable")} –{" "}
                      {formatUtcDate(activeLease.endDateUtc, "Unavailable")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Monthly rent</dt>
                    <dd>{formatCurrency(activeLease.monthlyRent)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Security deposit</dt>
                    <dd>{formatCurrency(activeLease.securityDeposit)}</dd>
                  </div>
                </dl>
              ) : (
                <p className="text-sm text-muted">No active lease is linked to your account.</p>
              )}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <PaymentReceiptModal
        open={receipt !== null}
        receipt={receipt}
        isLoadingDetails={isLoadingReceiptDetails}
        onClose={() => setReceiptPayment(null)}
      />
    </div>
  );
}
