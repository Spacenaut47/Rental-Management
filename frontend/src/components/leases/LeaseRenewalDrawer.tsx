import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, LoaderCircle } from "lucide-react";
import { useAppDispatch } from "../../app/hooks";
import { toastAdded } from "../../features/toasts/toastSlice";
import { formatCurrency } from "../../lib/currency";
import { formatUtcDate } from "../../lib/dates";
import { getErrorMessage } from "../../lib/errors";
import { cn } from "../../lib/utils";
import {
  useListDocumentsQuery,
  useRenewDocumentMutation,
  type LeaseAgreementRenew,
} from "../../services/endpoints/documentsApi";
import type { Lease } from "../../services/endpoints/leasesApi";
import Button from "../ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import FormSheet from "../ui/FormSheet";
import { Input } from "../ui/input";
import { ToggleGroup, ToggleGroupItem } from "../ui/toggle-group";

export type LeaseRenewalLease = Pick<
  Lease,
  "id" | "unitId" | "tenantId" | "startDateUtc" | "endDateUtc" | "monthlyRent"
> & {
  securityDeposit?: number;
};

type LeaseRenewalDrawerProps = {
  open: boolean;
  lease: LeaseRenewalLease | null;
  onClose: () => void;
  onRenewed?: (agreement: { id: number }) => void;
};

type WizardStep = 1 | 2 | 3;
type RentAdjustmentMode = "percent" | "flat" | "custom";

const STEPS: Array<{ step: WizardStep; label: string }> = [
  { step: 1, label: "Term & Dates" },
  { step: 2, label: "Rent Adjustment" },
  { step: 3, label: "Review & Confirm" },
];

const ADJUSTMENT_LABELS: Record<RentAdjustmentMode, string> = {
  percent: "% increase",
  flat: "Flat amount",
  custom: "Custom rent",
};

const ADJUSTMENT_INPUT_LABELS: Record<RentAdjustmentMode, string> = {
  percent: "Increase percentage",
  flat: "Flat increase amount (USD)",
  custom: "Custom monthly rent (USD)",
};

function toDateInput(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
}

function fromDateInput(value: string): string {
  return `${value}T00:00:00.000Z`;
}

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Mirrors the backend renewal default: the next term begins when the current
 * lease ends and keeps the current lease duration.
 */
function defaultRenewalDates(source: { startDateUtc: string; endDateUtc: string }): {
  start: string;
  end: string;
} {
  const currentStart = new Date(source.startDateUtc);
  const currentEnd = new Date(source.endDateUtc);
  if (Number.isNaN(currentStart.getTime()) || Number.isNaN(currentEnd.getTime())) {
    return { start: toDateInput(source.endDateUtc), end: "" };
  }
  const durationMs = Math.max(0, currentEnd.getTime() - currentStart.getTime());
  const nextEnd = new Date(currentEnd.getTime() + durationMs);
  return {
    start: toDateInput(currentEnd.toISOString()),
    end: toDateInput(nextEnd.toISOString()),
  };
}

function termMonthsBetween(startDate: string, endDate: string): number {
  if (!startDate || !endDate) return 0;
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return 0;
  const rawMonths =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    (end.getUTCMonth() - start.getUTCMonth()) +
    (end.getUTCDate() - start.getUTCDate()) / 30;
  return Math.max(0, Math.round(rawMonths * 100) / 100);
}

function calculateNewRent(
  baseRent: number,
  mode: RentAdjustmentMode,
  rawValue: string,
): number | null {
  if (rawValue.trim() === "") return null;
  const value = Number(rawValue);
  if (!Number.isFinite(value) || value < 0) return null;
  const next =
    mode === "percent" ? baseRent * (1 + value / 100) : mode === "flat" ? baseRent + value : value;
  const rounded = roundCurrency(next);
  return Number.isFinite(rounded) ? rounded : null;
}

function validateTerm(startDate: string, endDate: string): string {
  if (!startDate || !endDate) return "Next term start and end dates are required.";
  const start = new Date(`${startDate}T00:00:00Z`).getTime();
  const end = new Date(`${endDate}T00:00:00Z`).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return "Next term end date must be after the start date.";
  }
  return "";
}

type LeaseRenewalWizardProps = {
  lease: LeaseRenewalLease;
  onClose: () => void;
  onRenewed?: (agreement: { id: number }) => void;
};

function LeaseRenewalWizard({ lease, onClose, onRenewed }: LeaseRenewalWizardProps) {
  const dispatch = useAppDispatch();
  const [step, setStep] = useState<WizardStep>(1);
  const [startDateOverride, setStartDateOverride] = useState<string | null>(null);
  const [endDateOverride, setEndDateOverride] = useState<string | null>(null);
  const [mode, setMode] = useState<RentAdjustmentMode>("percent");
  const [adjustments, setAdjustments] = useState<{
    percent: string;
    flat: string;
    custom: string | null;
  }>({
    percent: "0",
    flat: "0",
    custom: null,
  });
  const [error, setError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const signedQuery = useListDocumentsQuery({
    leaseId: lease.id,
    status: "Signed",
    pageSize: 10,
    sortBy: "createdAtUtc",
    sortDir: "desc",
  });
  const expiredQuery = useListDocumentsQuery({
    leaseId: lease.id,
    status: "Expired",
    pageSize: 10,
    sortBy: "createdAtUtc",
    sortDir: "desc",
  });
  const documentsLoading = signedQuery.isLoading || expiredQuery.isLoading;
  const documentsError = signedQuery.isError || expiredQuery.isError;
  const refetchDocuments = () => {
    void signedQuery.refetch();
    void expiredQuery.refetch();
  };
  const [renewDocument, { isLoading: renewing }] = useRenewDocumentMutation();

  const sourceAgreement = useMemo(() => {
    const eligible = [...(signedQuery.data?.items ?? []), ...(expiredQuery.data?.items ?? [])];
    return [...eligible].sort((a, b) => {
      const createdA = new Date(a.createdAtUtc).getTime();
      const createdB = new Date(b.createdAtUtc).getTime();
      return (createdB || 0) - (createdA || 0) || b.version - a.version;
    })[0];
  }, [signedQuery.data?.items, expiredQuery.data?.items]);

  const effectiveSource = sourceAgreement ?? lease;
  const defaultDates = useMemo(() => defaultRenewalDates(effectiveSource), [effectiveSource]);
  const startDate = startDateOverride ?? defaultDates.start;
  const endDate = endDateOverride ?? defaultDates.end;

  const currentRent = sourceAgreement?.monthlyRent ?? lease.monthlyRent;
  const adjustmentValue =
    mode === "custom" ? (adjustments.custom ?? String(currentRent)) : adjustments[mode];
  const newRent = calculateNewRent(currentRent, mode, adjustmentValue);
  const months = termMonthsBetween(startDate, endDate);
  const rawTotal = newRent === null ? null : roundCurrency(newRent * months);
  const totalTermValue = rawTotal !== null && Number.isFinite(rawTotal) ? rawTotal : null;

  const currentStepIndex = STEPS.findIndex((item) => item.step === step);
  const adjustmentSummary =
    newRent === null
      ? "Enter a valid adjustment to calculate the new rent."
      : mode === "percent"
        ? `${adjustmentValue.trim() || "0"}% increase from ${formatCurrency(currentRent)}`
        : mode === "flat"
          ? `${formatCurrency(Number(adjustmentValue))} flat increase from ${formatCurrency(currentRent)}`
          : `Custom rent set from ${formatCurrency(currentRent)}`;

  const goNext = () => {
    if (step === 1) {
      const termError = validateTerm(startDate, endDate);
      if (termError) {
        setError(termError);
        return;
      }
      setError("");
      setStep(2);
      return;
    }
    if (step === 2) {
      if (newRent === null) {
        setError(
          mode === "custom"
            ? "Enter a valid custom monthly rent."
            : "Enter a valid rent adjustment amount.",
        );
        return;
      }
      setError("");
      setStep(3);
    }
  };

  const goBack = () => {
    setError("");
    if (step === 2) setStep(1);
    if (step === 3) setStep(2);
  };

  const submitRenewal = async (event: React.FormEvent) => {
    event.preventDefault();
    if (step !== 3 || renewing || newRent === null || !sourceAgreement) return;
    const termError = validateTerm(startDate, endDate);
    if (termError) {
      setSubmitError(termError);
      return;
    }
    setSubmitError("");
    const body: LeaseAgreementRenew = {
      startDateUtc: fromDateInput(startDate),
      endDateUtc: fromDateInput(endDate),
      monthlyRent: newRent,
    };
    try {
      const renewed = await renewDocument({ id: sourceAgreement.id, body }).unwrap();
      if (!mountedRef.current) return;
      dispatch(toastAdded("Renewal agreement generated as a new draft.", "success"));
      onRenewed?.(renewed);
      onClose();
    } catch (err) {
      if (!mountedRef.current) return;
      setSubmitError(getErrorMessage(err, "Failed to renew lease."));
    }
  };

  return (
    <FormSheet
      open
      title="Renew Lease"
      description={`Renew lease #${lease.id}`}
      onClose={onClose}
      wide
    >
      <form onSubmit={submitRenewal} className="space-y-5">
        <ol aria-label="Renewal steps" className="grid gap-2 sm:grid-cols-3">
          {STEPS.map((item, index) => {
            const complete = index < currentStepIndex;
            const current = item.step === step;
            return (
              <li
                key={item.step}
                aria-current={current ? "step" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm",
                  complete && "border-success-line bg-success-soft/70 text-success-dark",
                  current && "border-brand bg-brand-soft text-brand-dark",
                  !complete && !current && "border-line bg-surface-muted/60 text-muted",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold",
                    complete && "bg-success-soft text-success-dark",
                    current && "bg-brand text-white",
                    !complete && !current && "bg-surface-muted text-muted",
                  )}
                >
                  {complete ? <Check className="h-3.5 w-3.5" /> : item.step}
                </span>
                <span className="font-medium">{item.label}</span>
              </li>
            );
          })}
        </ol>

        {step === 1 ? (
          <section aria-label="Term and dates" className="space-y-4">
            <div>
              <h3 className="font-display text-lg font-medium text-ink">Term &amp; Dates</h3>
              <p className="mt-1 text-sm text-muted">
                Confirm the next term. Dates are pre-filled from the current lease end date.
              </p>
            </div>
            <Card className="bg-surface-muted/50">
              <CardContent className="grid gap-3 p-4 text-sm sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold tracking-wide text-muted uppercase">
                    Current term
                  </p>
                  <p className="mt-1 text-ink">
                    {formatUtcDate(effectiveSource.startDateUtc)} -{" "}
                    {formatUtcDate(effectiveSource.endDateUtc)}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold tracking-wide text-muted uppercase">
                    Current monthly rent
                  </p>
                  <p className="mt-1 text-ink">{formatCurrency(currentRent)}</p>
                </div>
              </CardContent>
            </Card>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="renew-start-date" className="block text-sm font-medium text-ink">
                  Next term start date
                </label>
                <Input
                  id="renew-start-date"
                  type="date"
                  value={startDate}
                  onChange={(event) => {
                    setStartDateOverride(event.target.value);
                    setError("");
                  }}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="renew-end-date" className="block text-sm font-medium text-ink">
                  Next term end date
                </label>
                <Input
                  id="renew-end-date"
                  type="date"
                  value={endDate}
                  onChange={(event) => {
                    setEndDateOverride(event.target.value);
                    setError("");
                  }}
                  required
                />
              </div>
            </div>
            {error ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}
            <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
              <Button type="button" variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button type="button" onClick={goNext}>
                Next: Rent Adjustment
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </section>
        ) : null}

        {step === 2 ? (
          <section aria-label="Rent adjustment" className="space-y-4">
            <div>
              <h3 className="font-display text-lg font-medium text-ink">Rent Adjustment</h3>
              <p className="mt-1 text-sm text-muted">
                Choose how the renewed monthly rent should be adjusted.
              </p>
            </div>
            <div className="space-y-2">
              <p id="renew-adjustment-mode-label" className="text-sm font-medium text-ink">
                Adjustment method
              </p>
              <ToggleGroup
                type="single"
                value={mode}
                onValueChange={(value) => {
                  if (value === "percent" || value === "flat" || value === "custom") {
                    setMode(value);
                    setError("");
                  }
                }}
                aria-labelledby="renew-adjustment-mode-label"
                className="flex-wrap"
              >
                {(["percent", "flat", "custom"] as const).map((option) => (
                  <ToggleGroupItem key={option} value={option} title={ADJUSTMENT_LABELS[option]}>
                    {ADJUSTMENT_LABELS[option]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            <div className="max-w-sm space-y-1.5">
              <label htmlFor="renew-rent-adjustment" className="block text-sm font-medium text-ink">
                {ADJUSTMENT_INPUT_LABELS[mode]}
              </label>
              <Input
                id="renew-rent-adjustment"
                type="number"
                min={0}
                step={mode === "percent" ? "0.1" : "0.01"}
                value={adjustmentValue}
                onChange={(event) => {
                  setAdjustments((current) => ({ ...current, [mode]: event.target.value }));
                  setError("");
                }}
              />
            </div>

            <div aria-live="polite" className="grid gap-3 sm:grid-cols-2">
              <Card>
                <CardHeader className="p-4">
                  <CardDescription>Current monthly rent</CardDescription>
                  <CardTitle as="h4" className="text-2xl">
                    {formatCurrency(currentRent)}
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card className="border-brand/40 bg-brand-soft/40">
                <CardHeader className="p-4">
                  <CardDescription>New monthly rent</CardDescription>
                  <CardTitle as="h4" className="text-2xl text-brand-dark">
                    {newRent === null ? "—" : formatCurrency(newRent)}
                  </CardTitle>
                </CardHeader>
              </Card>
            </div>
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-end justify-between gap-2 p-4">
                <div>
                  <CardDescription>Total term value</CardDescription>
                  <CardTitle as="h4" className="text-2xl">
                    {totalTermValue === null ? "—" : formatCurrency(totalTermValue)}
                  </CardTitle>
                </div>
                <p className="text-sm text-muted">
                  {months > 0
                    ? `${months.toFixed(months % 1 === 0 ? 0 : 1)} months`
                    : "Set term dates"}
                </p>
              </CardHeader>
            </Card>
            <p className="text-sm text-muted">{adjustmentSummary}</p>

            {error ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}
            <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4">
              <Button type="button" variant="secondary" onClick={goBack}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </Button>
              <Button type="button" onClick={goNext}>
                Next: Review &amp; Confirm
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </section>
        ) : null}

        {step === 3 ? (
          <section aria-label="Review and confirm" className="space-y-4">
            <div>
              <h3 className="font-display text-lg font-medium text-ink">Review &amp; Confirm</h3>
              <p className="mt-1 text-sm text-muted">
                Review the renewed agreement terms before confirming.
              </p>
            </div>
            <Card>
              <CardHeader>
                <CardTitle as="h4" className="text-base">
                  Lease #{lease.id} renewal
                </CardTitle>
                <CardDescription>
                  Unit #{lease.unitId} · Tenant #{lease.tenantId}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
                      Next term
                    </dt>
                    <dd className="mt-1 text-ink">
                      {formatUtcDate(fromDateInput(startDate))} -{" "}
                      {formatUtcDate(fromDateInput(endDate))}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
                      Lease duration
                    </dt>
                    <dd className="mt-1 text-ink">
                      {months > 0 ? `${months.toFixed(months % 1 === 0 ? 0 : 1)} months` : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
                      Current monthly rent
                    </dt>
                    <dd className="mt-1 text-ink">{formatCurrency(currentRent)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
                      New monthly rent
                    </dt>
                    <dd className="mt-1 font-medium text-brand-dark">
                      {newRent === null ? "—" : formatCurrency(newRent)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
                      Total term value
                    </dt>
                    <dd className="mt-1 text-ink">
                      {totalTermValue === null ? "—" : formatCurrency(totalTermValue)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
                      Rent adjustment
                    </dt>
                    <dd className="mt-1 text-ink">{adjustmentSummary}</dd>
                  </div>
                </dl>
              </CardContent>
            </Card>

            {documentsLoading ? (
              <p role="status" className="flex items-center gap-2 text-sm text-muted">
                <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                Checking lease agreements...
              </p>
            ) : documentsError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-3 rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger-dark"
              >
                <span>Could not load agreements for this lease.</span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void refetchDocuments()}
                >
                  Retry loading agreements
                </Button>
              </div>
            ) : sourceAgreement ? (
              <p className="rounded-lg border border-line bg-surface-muted/50 px-3 py-2 text-sm text-muted">
                Source agreement: #{sourceAgreement.id} ({sourceAgreement.status}, v
                {sourceAgreement.version})
              </p>
            ) : (
              <div
                role="status"
                className="space-y-2 rounded-lg border border-warning-line bg-warning-soft p-3 text-sm text-warning-dark"
              >
                <p>
                  Renewal requires a signed or expired agreement for this lease. Generate and sign
                  an agreement in Documents first.
                </p>
                <Link
                  to="/documents"
                  className="inline-flex rounded-sm font-medium underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                >
                  Open Documents
                </Link>
              </div>
            )}

            {submitError ? (
              <p role="alert" className="text-sm text-danger">
                {submitError}
              </p>
            ) : null}
            <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4">
              <Button type="button" variant="secondary" onClick={goBack} disabled={renewing}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </Button>
              <Button
                type="submit"
                disabled={renewing || documentsLoading || documentsError || !sourceAgreement}
              >
                {renewing ? (
                  <>
                    <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Renewing...
                  </>
                ) : (
                  "Confirm Renewal"
                )}
              </Button>
            </div>
          </section>
        ) : null}
      </form>
    </FormSheet>
  );
}

export default function LeaseRenewalDrawer({
  open,
  lease,
  onClose,
  onRenewed,
}: LeaseRenewalDrawerProps) {
  if (!open || !lease) return null;
  return (
    <LeaseRenewalWizard key={lease.id} lease={lease} onClose={onClose} onRenewed={onRenewed} />
  );
}
