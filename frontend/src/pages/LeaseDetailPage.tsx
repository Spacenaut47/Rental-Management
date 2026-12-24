import { useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { Download, Eye, FileText, Pencil, Plus, Wallet } from "lucide-react";
import RoleGate from "../features/auth/RoleGate";
import HubLink from "../components/hub/HubLink";
import { AddChargeDrawer, RecordPaymentDrawer } from "../components/hub/QuickCreateDrawers";
import { Badge } from "../components/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "../components/ui/breadcrumb";
import Button from "../components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader } from "../components/ui/card";
import DataTable, { type DataTableColumn } from "../components/ui/DataTable";
import { Skeleton } from "../components/ui/skeleton";
import useAuthHttp from "../hooks/useAuthHttp";
import { formatCurrency } from "../lib/currency";
import { formatUtcDate } from "../lib/dates";
import { entityCode } from "../lib/entityCodes";
import { getErrorMessage } from "../lib/errors";
import { agreementStatusLabel, leaseTenantRoleLabel } from "../lib/labels";
import { buildLedgerRows, type LedgerRow } from "../lib/ledger";
import { openDocumentPdf } from "../lib/pdf";
import { useListDocumentsQuery } from "../services/endpoints/documentsApi";
import {
  useGetLeaseLedgerBalanceQuery,
  useGetLeaseLedgerQuery,
} from "../services/endpoints/invoicesApi";
import { useGetLeaseQuery, type Lease } from "../services/endpoints/leasesApi";

function isNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    (error as { status?: unknown }).status === 404
  );
}

function getLeaseProgress(lease: Lease) {
  const startMs = new Date(lease.startDateUtc).getTime();
  const endMs = new Date(lease.endDateUtc).getTime();
  const nowMs = Date.now();
  const totalMs = Math.max(1, endMs - startMs);
  const progressPct = Math.max(0, Math.min(100, Math.round(((nowMs - startMs) / totalMs) * 100)));
  const daysRemaining = Math.ceil((endMs - nowMs) / (24 * 3600 * 1000));

  let caption: string;
  if (nowMs < startMs) {
    caption = `Starts ${formatUtcDate(lease.startDateUtc)}`;
  } else if (nowMs >= endMs) {
    caption = `Ended ${formatUtcDate(lease.endDateUtc)}`;
  } else {
    caption = `${progressPct}% elapsed · ${daysRemaining} day${daysRemaining === 1 ? "" : "s"} remaining`;
  }

  return { progressPct, caption };
}

function agreementBadgeVariant(
  status: string,
): "secondary" | "warning" | "success" | "destructive" {
  if (status === "Signed") return "success";
  if (status === "PendingSignature") return "warning";
  if (status === "Expired") return "destructive";
  return "secondary";
}

function DetailLoadingSkeleton() {
  return (
    <div className="w-full px-4 py-6 sm:px-6 lg:px-8" role="status">
      <span className="sr-only">Loading lease…</span>
      <Skeleton className="mb-4 h-4 w-40" />
      <Card className="mb-6 space-y-4 p-5">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-80 max-w-full" />
        <Skeleton className="h-3 w-full" />
        <div className="grid gap-4 pt-2 sm:grid-cols-2 xl:grid-cols-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </Card>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

function NotFoundCard() {
  return (
    <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
      <Breadcrumb className="mb-4">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link to="/leases">Leases</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Lease not found</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <h1 className="font-display text-2xl font-medium tracking-tight">Lease not found</h1>
          <CardDescription>
            The lease you are looking for does not exist or may have been removed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild>
            <Link to="/leases">Back to leases</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

export default function LeaseDetailPage() {
  const params = useParams<{ id: string }>();
  const location = useLocation();
  const http = useAuthHttp();

  const rawId = params.id ?? location.pathname.split("/").filter(Boolean)[1] ?? "";
  const leaseId = /^\d+$/.test(rawId) ? Number(rawId) : 0;
  const validId = leaseId > 0;

  const leaseQuery = useGetLeaseQuery(leaseId, { skip: !validId });
  const balanceQuery = useGetLeaseLedgerBalanceQuery(leaseId, { skip: !validId });
  const ledgerQuery = useGetLeaseLedgerQuery(leaseId, { skip: !validId });
  const documentsQuery = useListDocumentsQuery({ leaseId, pageSize: 20 }, { skip: !validId });

  const [drawer, setDrawer] = useState<"payment" | "charge" | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const ledgerRows = useMemo(
    () => buildLedgerRows(ledgerQuery.data?.invoices ?? [], ledgerQuery.data?.payments ?? []),
    [ledgerQuery.data],
  );

  const latestDocument = useMemo(() => {
    const items = documentsQuery.data?.items ?? [];
    if (items.length === 0) return null;
    return [...items].sort((a, b) => {
      if (b.version !== a.version) return b.version - a.version;
      return new Date(b.createdAtUtc).getTime() - new Date(a.createdAtUtc).getTime();
    })[0];
  }, [documentsQuery.data]);

  if (!validId) return <NotFoundCard />;

  if (leaseQuery.isLoading) {
    return <DetailLoadingSkeleton />;
  }

  if (leaseQuery.isError) {
    if (isNotFoundError(leaseQuery.error)) return <NotFoundCard />;
    return (
      <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
        <Card className="mx-auto max-w-xl">
          <CardHeader>
            <h1 className="font-display text-2xl font-medium tracking-tight">
              Unable to load lease
            </h1>
            <CardDescription role="alert">
              {getErrorMessage(leaseQuery.error, "The lease could not be loaded.")}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => void leaseQuery.refetch()}>
              Try again
            </Button>
            <Button asChild variant="secondary">
              <Link to="/leases">Back to leases</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const lease = leaseQuery.data;
  if (!lease) return <NotFoundCard />;

  const code = lease.code ?? entityCode("Lease", lease.id);
  const { progressPct, caption } = getLeaseProgress(lease);
  const coTenants =
    lease.tenants && lease.tenants.length > 0
      ? lease.tenants
      : [{ tenantId: lease.tenantId, tenantName: lease.tenantName, role: 1 }];

  const openPdf = async (id: number, mode: "download" | "preview") => {
    setPdfError(null);
    try {
      await openDocumentPdf(http, id, mode);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      setPdfError(
        message.includes("Popup blocked")
          ? message
          : "The PDF could not be loaded. Please try again.",
      );
    }
  };

  const ledgerColumns: DataTableColumn<LedgerRow>[] = [
    {
      id: "date",
      header: "Date",
      cell: (row) => (
        <span className={row.voided ? "text-muted line-through" : undefined}>
          {formatUtcDate(row.date)}
        </span>
      ),
    },
    {
      id: "entry",
      header: "Entry",
      cell: (row) => (
        <div className={row.voided ? "min-w-0 opacity-60" : "min-w-0"}>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={
                row.voided ? "font-medium text-muted line-through" : "font-medium text-ink"
              }
            >
              {row.label}
            </span>
            {row.voided ? <Badge variant="secondary">Void</Badge> : null}
          </div>
          {row.sublabel ? <p className="text-xs text-muted">{row.sublabel}</p> : null}
        </div>
      ),
    },
    {
      id: "charge",
      header: "Charge",
      align: "right",
      cell: (row) =>
        row.charge != null ? (
          <span className={row.voided ? "text-muted line-through" : undefined}>
            {formatCurrency(row.charge)}
          </span>
        ) : (
          "—"
        ),
    },
    {
      id: "payment",
      header: "Payment",
      align: "right",
      cell: (row) => (row.payment != null ? formatCurrency(row.payment) : "—"),
    },
    {
      id: "balance",
      header: "Balance",
      align: "right",
      cell: (row) => (
        <span className="font-medium tabular-nums text-ink">{formatCurrency(row.balance)}</span>
      ),
    },
  ];

  const balance = balanceQuery.data;

  return (
    <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
      <Breadcrumb className="mb-4">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link to="/leases">Leases</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{code}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <Card className="mb-6">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl font-medium tracking-tight">Lease {code}</h1>
                <Badge variant={lease.isActive ? "success" : "secondary"}>
                  {lease.isActive ? "Active" : "Inactive"}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                {lease.propertyId != null ? (
                  <HubLink
                    entity="property"
                    id={lease.propertyId}
                    className="rounded-sm font-medium text-brand hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                  >
                    {lease.propertyName ? `${lease.propertyName} · ` : ""}
                    {lease.unitNumber ? `Unit ${lease.unitNumber}` : `Unit #${lease.unitId}`}
                  </HubLink>
                ) : (
                  <span>
                    {lease.unitNumber ? `Unit ${lease.unitNumber}` : `Unit #${lease.unitId}`}
                  </span>
                )}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {coTenants.map((ct) => (
                  <HubLink
                    key={ct.tenantId}
                    entity="tenant"
                    id={ct.tenantId}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-muted px-2.5 py-1 text-xs font-medium text-ink transition hover:border-brand/40 hover:text-brand focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                  >
                    <span>{ct.tenantName ?? `Tenant #${ct.tenantId}`}</span>
                    <span className="text-muted">· {leaseTenantRoleLabel(ct.role)}</span>
                  </HubLink>
                ))}
              </div>
            </div>

            <RoleGate allow={["Admin", "Manager"]}>
              <div className="flex flex-wrap gap-2">
                <Button type="button" onClick={() => setDrawer("payment")}>
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                  Record Payment
                </Button>
                <Button type="button" variant="secondary" onClick={() => setDrawer("charge")}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add Charge
                </Button>
                <Button asChild variant="secondary">
                  <Link to={`/leases?edit=${lease.id}`}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    Edit lease
                  </Link>
                </Button>
              </div>
            </RoleGate>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span>
                {formatUtcDate(lease.startDateUtc)} – {formatUtcDate(lease.endDateUtc)}
              </span>
              <span>{caption}</span>
            </div>
            <div
              role="progressbar"
              aria-label="Lease term progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPct}
              className="h-2 w-full overflow-hidden rounded-full bg-surface-muted"
            >
              <div
                className="h-full rounded-full bg-brand transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-lg border border-line bg-surface-muted/50 p-4">
              <dt className="text-xs font-medium tracking-wide text-muted uppercase">
                Monthly rent
              </dt>
              <dd className="mt-1">
                <span className="block text-2xl font-semibold tabular-nums text-ink">
                  {formatCurrency(lease.monthlyRent)}
                </span>
                <span className="block text-xs text-muted">Contracted rate</span>
              </dd>
            </div>
            <div className="rounded-lg border border-line bg-surface-muted/50 p-4">
              <dt className="text-xs font-medium tracking-wide text-muted uppercase">
                Security deposit
              </dt>
              <dd className="mt-1">
                <span className="block text-2xl font-semibold tabular-nums text-ink">
                  {formatCurrency(lease.securityDeposit)}
                </span>
                <span className="block text-xs text-muted">Held on lease</span>
              </dd>
            </div>
            <div className="rounded-lg border border-line bg-surface-muted/50 p-4">
              <dt className="text-xs font-medium tracking-wide text-muted uppercase">
                Balance due
              </dt>
              <dd className="mt-1">
                <span className="block text-2xl font-semibold tabular-nums text-ink">
                  {balanceQuery.isLoading
                    ? "Loading…"
                    : balanceQuery.isError
                      ? "—"
                      : formatCurrency(balance?.balanceDue ?? 0)}
                </span>
                <span className="block text-xs text-muted">
                  {balanceQuery.isError
                    ? "Balance unavailable"
                    : `${formatCurrency(balance?.overdueBalance ?? 0)} overdue`}
                </span>
              </dd>
            </div>
            <div className="rounded-lg border border-line bg-surface-muted/50 p-4">
              <dt className="text-xs font-medium tracking-wide text-muted uppercase">Total paid</dt>
              <dd className="mt-1">
                <span className="block text-2xl font-semibold tabular-nums text-ink">
                  {balanceQuery.isLoading
                    ? "Loading…"
                    : balanceQuery.isError
                      ? "—"
                      : formatCurrency(balance?.totalPaid ?? 0)}
                </span>
                <span className="block text-xs text-muted">Posted payments</span>
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <div className="space-y-6">
        <DataTable
          title="Charges & payments ledger"
          tableLabel="Lease ledger"
          columns={ledgerColumns}
          data={ledgerRows}
          isLoading={ledgerQuery.isLoading}
          isError={ledgerQuery.isError}
          errorMessage="Failed to load lease ledger."
          onRetry={() => {
            void ledgerQuery.refetch();
          }}
          emptyTitle="No ledger entries yet"
          emptyDescription="Charges and payments posted to this lease will appear here."
        />

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-muted" aria-hidden="true" />
                <h2 className="text-lg font-medium text-ink">Lease agreement PDF</h2>
                {latestDocument ? (
                  <Badge variant={agreementBadgeVariant(latestDocument.status)}>
                    {agreementStatusLabel(latestDocument.status)}
                  </Badge>
                ) : null}
              </div>
              {latestDocument ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label={`Preview PDF for agreement ${latestDocument.id}`}
                    onClick={() => void openPdf(latestDocument.id, "preview")}
                  >
                    <Eye className="h-4 w-4" aria-hidden="true" />
                    Preview PDF
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label={`Download PDF agreement ${latestDocument.id}`}
                    onClick={() => void openPdf(latestDocument.id, "download")}
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Download PDF
                  </Button>
                </div>
              ) : null}
            </div>
          </CardHeader>
          <CardContent>
            {documentsQuery.isLoading ? (
              <p className="text-sm text-muted">Loading lease agreement…</p>
            ) : documentsQuery.isError ? (
              <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
                <span>Failed to load lease agreements.</span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void documentsQuery.refetch()}
                >
                  Retry
                </Button>
              </div>
            ) : latestDocument ? (
              <p className="text-sm text-muted">
                {latestDocument.code ?? `DOC-${latestDocument.id}`} · Version{" "}
                {latestDocument.version} · Created {formatUtcDate(latestDocument.createdAtUtc)}
              </p>
            ) : (
              <p className="text-sm text-muted">
                No lease agreement generated yet.{" "}
                <Link to="/documents" className="font-medium text-brand hover:underline">
                  Manage lease agreements
                </Link>
              </p>
            )}
            {pdfError ? (
              <p role="alert" className="mt-2 text-sm text-danger">
                {pdfError}
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <RoleGate allow={["Admin", "Manager"]}>
        <RecordPaymentDrawer
          open={drawer === "payment"}
          onClose={() => setDrawer(null)}
          leases={[lease]}
          defaultLeaseId={lease.id}
          lockLease
        />
        <AddChargeDrawer
          open={drawer === "charge"}
          onClose={() => setDrawer(null)}
          leases={[lease]}
          defaultLeaseId={lease.id}
          lockLease
        />
      </RoleGate>
    </div>
  );
}
