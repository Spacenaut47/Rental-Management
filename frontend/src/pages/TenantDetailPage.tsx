import { useMemo, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import HubLink from "../components/hub/HubLink";
import { AddChargeDrawer, NewLeaseDrawer } from "../components/hub/QuickCreateDrawers";
import { Building2, FileText, Mail, Pencil, Phone, Plus, Wallet } from "lucide-react";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { toastAdded } from "../features/toasts/toastSlice";
import RoleGate from "../features/auth/RoleGate";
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
import FormSheet from "../components/ui/FormSheet";
import { Skeleton } from "../components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";
import UserAvatar from "../components/ui/UserAvatar";
import { formatCurrency } from "../lib/currency";
import { formatUtcDate } from "../lib/dates";
import { getErrorMessage } from "../lib/errors";
import {
  agreementStatusLabel,
  maintenancePriorityLabel,
  maintenanceStatusLabel,
  paymentMethodLabel,
  paymentMethodLabels,
} from "../lib/labels";
import {
  useGetTenantQuery,
  useUpdateTenantMutation,
  type TenantCreate,
} from "../services/endpoints/tenantsApi";
import { useListLeasesQuery, type Lease } from "../services/endpoints/leasesApi";
import { useListUnitsQuery } from "../services/endpoints/unitsApi";
import { useListPropertiesQuery } from "../services/endpoints/propertiesApi";
import {
  useListPaymentsQuery,
  useCreatePaymentMutation,
  type Payment,
} from "../services/endpoints/paymentsApi";
import {
  useListMaintenanceQuery,
  type MaintenanceItem,
} from "../services/endpoints/maintenanceApi";
import { useListDocumentsQuery, type LeaseAgreement } from "../services/endpoints/documentsApi";
import {
  useListTenantInvitationsQuery,
  type TenantInvitation,
} from "../services/endpoints/tenantInvitationsApi";

const tabValues = ["overview", "payments", "maintenance", "documents"] as const;
type TabValue = (typeof tabValues)[number];

function resolveTab(value: string | null): TabValue {
  return tabValues.includes(value as TabValue) ? (value as TabValue) : "overview";
}

function isNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    (error as { status?: unknown }).status === 404
  );
}

const emptyTenantForm: TenantCreate = { firstName: "", lastName: "", email: "", phone: "" };

type PaymentFormState = {
  amount: number;
  method: number;
  reference: string;
  notes: string;
};

const emptyPaymentForm: PaymentFormState = {
  amount: 1200,
  method: 3,
  reference: "",
  notes: "",
};

function todayInputValue() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function TenantFields({
  form,
  setForm,
}: {
  form: TenantCreate;
  setForm: (next: TenantCreate) => void;
}) {
  const update = (key: keyof TenantCreate, value: string) => setForm({ ...form, [key]: value });

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="field">
        <label htmlFor="detail-tenant-firstname" className="field-label">
          First Name
        </label>
        <input
          id="detail-tenant-firstname"
          className="field-input"
          value={form.firstName}
          onChange={(event) => update("firstName", event.target.value)}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="detail-tenant-lastname" className="field-label">
          Last Name
        </label>
        <input
          id="detail-tenant-lastname"
          className="field-input"
          value={form.lastName}
          onChange={(event) => update("lastName", event.target.value)}
          required
        />
      </div>
      <div className="col-span-2 field">
        <label htmlFor="detail-tenant-email" className="field-label">
          Email
        </label>
        <input
          id="detail-tenant-email"
          className="field-input"
          type="email"
          value={form.email}
          onChange={(event) => update("email", event.target.value)}
          required
        />
      </div>
      <div className="col-span-2 field">
        <label htmlFor="detail-tenant-phone" className="field-label">
          Phone (optional)
        </label>
        <input
          id="detail-tenant-phone"
          className="field-input"
          value={form.phone ?? ""}
          onChange={(event) => update("phone", event.target.value)}
        />
      </div>
    </div>
  );
}

function agreementBadgeVariant(
  status: string,
): "secondary" | "warning" | "success" | "destructive" {
  if (status === "Signed") return "success";
  if (status === "PendingSignature") return "warning";
  if (status === "Expired") return "destructive";
  return "secondary";
}

function invitationBadgeVariant(
  status: string,
): "secondary" | "warning" | "success" | "destructive" {
  if (status === "Accepted") return "success";
  if (status === "Pending") return "warning";
  if (status === "Expired") return "destructive";
  return "secondary";
}

function currentMonthPaid(payments: { paidOnUtc: string; amount: number }[]) {
  const monthPrefix = new Date().toISOString().slice(0, 7);
  return payments
    .filter((payment) => payment.paidOnUtc.startsWith(monthPrefix))
    .reduce((sum, payment) => sum + payment.amount, 0);
}

function TenantPaymentSummary({
  leases,
  paymentsByLeaseId,
  isLoading,
  isError,
}: {
  leases: Lease[];
  paymentsByLeaseId: Map<number, Payment[]>;
  isLoading: boolean;
  isError: boolean;
}) {
  if (leases.length === 0) {
    return (
      <>
        <div className="rounded-lg border border-line bg-surface-muted/50 p-4">
          <dt className="text-xs font-medium tracking-wide text-muted uppercase">Total paid</dt>
          <dd className="mt-1">
            <span className="block text-2xl font-semibold tabular-nums text-ink">—</span>
            <span className="block text-xs text-muted">No active lease</span>
          </dd>
        </div>
        <div className="rounded-lg border border-line bg-surface-muted/50 p-4">
          <dt className="text-xs font-medium tracking-wide text-muted uppercase">
            Current balance
          </dt>
          <dd className="mt-1">
            <span className="block text-2xl font-semibold tabular-nums text-ink">—</span>
            <span className="block text-xs text-muted">No active lease</span>
          </dd>
        </div>
      </>
    );
  }

  if (leases.length === 1 && leases[0]) {
    const lease = leases[0];
    const payments = paymentsByLeaseId.get(lease.id) ?? [];
    const totalPaid = payments.reduce((sum, payment) => sum + payment.amount, 0);
    const balance = Math.max(0, lease.monthlyRent - currentMonthPaid(payments));

    return (
      <>
        <div className="rounded-lg border border-line bg-surface-muted/50 p-4">
          <dt className="text-xs font-medium tracking-wide text-muted uppercase">Total paid</dt>
          <dd className="mt-1">
            <span className="block text-2xl font-semibold tabular-nums text-ink">
              {isLoading ? "Loading…" : isError ? "—" : formatCurrency(totalPaid)}
            </span>
            <span className="block text-xs text-muted">Across lease #{lease.id}</span>
          </dd>
        </div>
        <div className="rounded-lg border border-line bg-surface-muted/50 p-4">
          <dt className="text-xs font-medium tracking-wide text-muted uppercase">
            Current balance
          </dt>
          <dd className="mt-1">
            <span className="block text-2xl font-semibold tabular-nums text-ink">
              {isLoading ? "Loading…" : isError ? "—" : formatCurrency(balance)}
            </span>
            <span className="block text-xs text-muted">This month</span>
          </dd>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="rounded-lg border border-line bg-surface-muted/50 p-4">
        <dt className="text-xs font-medium tracking-wide text-muted uppercase">Total paid</dt>
        <dd className="mt-1 space-y-1">
          {leases.map((lease) => {
            const totalPaid = (paymentsByLeaseId.get(lease.id) ?? []).reduce(
              (sum, payment) => sum + payment.amount,
              0,
            );
            return (
              <span key={lease.id} className="block text-base font-semibold tabular-nums text-ink">
                Lease #{lease.id}:{" "}
                {isLoading ? "Loading…" : isError ? "—" : formatCurrency(totalPaid)}
              </span>
            );
          })}
          <span className="block text-xs text-muted">Per active lease</span>
        </dd>
      </div>
      <div className="rounded-lg border border-line bg-surface-muted/50 p-4">
        <dt className="text-xs font-medium tracking-wide text-muted uppercase">Current balance</dt>
        <dd className="mt-1 space-y-1">
          {leases.map((lease) => {
            const balance = Math.max(
              0,
              lease.monthlyRent - currentMonthPaid(paymentsByLeaseId.get(lease.id) ?? []),
            );
            return (
              <span key={lease.id} className="block text-base font-semibold tabular-nums text-ink">
                Lease #{lease.id}:{" "}
                {isLoading ? "Loading…" : isError ? "—" : formatCurrency(balance)}
              </span>
            );
          })}
          <span className="block text-xs text-muted">This month · per lease</span>
        </dd>
      </div>
    </>
  );
}

function DetailLoadingSkeleton() {
  return (
    <div className="w-full px-4 py-6 sm:px-6 lg:px-8" role="status">
      <span className="sr-only">Loading tenant…</span>
      <Skeleton className="mb-4 h-4 w-40" />
      <Card className="mb-6 space-y-4 p-5">
        <div className="flex items-start gap-3">
          <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-4 w-80 max-w-full" />
            <Skeleton className="h-4 w-56 max-w-full" />
          </div>
        </div>
        <div className="grid gap-4 pt-2 sm:grid-cols-2 xl:grid-cols-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </Card>
      <Skeleton className="mb-3 h-10 w-full max-w-xl" />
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
              <Link to="/tenants">Tenants</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Tenant not found</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <h1 className="font-display text-2xl font-medium tracking-tight">Tenant not found</h1>
          <CardDescription>
            The tenant you are looking for does not exist or may have been removed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild>
            <Link to="/tenants">Back to tenants</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

export default function TenantDetailPage() {
  const dispatch = useAppDispatch();
  const role = useAppSelector((state) => state.auth.user?.role);
  const canManage = role === "Admin" || role === "Manager";
  const params = useParams<{ id: string }>();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = resolveTab(searchParams.get("tab"));

  const rawId = params.id ?? location.pathname.split("/").filter(Boolean)[1] ?? "";
  const tenantId = /^\d+$/.test(rawId) ? Number(rawId) : 0;
  const validId = tenantId > 0;

  const tenantQuery = useGetTenantQuery(tenantId, { skip: !validId });
  const leasesQuery = useListLeasesQuery({ tenantId, pageSize: 200 }, { skip: !validId });
  const unitsQuery = useListUnitsQuery(
    { pageSize: 200 },
    { skip: !validId || activeTab !== "maintenance" },
  );
  const propertiesQuery = useListPropertiesQuery(
    { pageSize: 200 },
    { skip: !validId || activeTab !== "maintenance" },
  );
  const maintenanceQuery = useListMaintenanceQuery({ tenantId, pageSize: 200 }, { skip: !validId });
  const documentsQuery = useListDocumentsQuery({ tenantId, pageSize: 200 }, { skip: !validId });
  const invitationsQuery = useListTenantInvitationsQuery(
    { tenantId, pageSize: 20 },
    { skip: !validId || !canManage },
  );

  const leases = useMemo(() => leasesQuery.data?.items ?? [], [leasesQuery.data]);
  const activeLeases = useMemo(() => leases.filter((lease) => lease.isActive), [leases]);
  const paymentsQuery = useListPaymentsQuery(
    { tenantId, pageSize: 200 },
    { skip: !validId || (activeLeases.length === 0 && activeTab !== "payments") },
  );

  const [updateTenant, { isLoading: updatingTenant }] = useUpdateTenantMutation();
  const [createPayment, { isLoading: creatingPayment }] = useCreatePaymentMutation();

  const [sheet, setSheet] = useState<"edit" | "payment" | null>(null);
  const [newLeaseOpen, setNewLeaseOpen] = useState(false);
  const [chargeOpen, setChargeOpen] = useState(false);
  const [tenantForm, setTenantForm] = useState<TenantCreate>(emptyTenantForm);
  const [paymentForm, setPaymentForm] = useState<PaymentFormState>(emptyPaymentForm);
  const [paidOn, setPaidOn] = useState(todayInputValue);
  const [selectedLeaseId, setSelectedLeaseId] = useState(0);
  const [tenantError, setTenantError] = useState("");
  const [paymentError, setPaymentError] = useState("");

  const units = useMemo(() => unitsQuery.data?.items ?? [], [unitsQuery.data]);
  const properties = useMemo(() => propertiesQuery.data?.items ?? [], [propertiesQuery.data]);
  const maintenance = maintenanceQuery.data?.items ?? [];
  const documents = documentsQuery.data?.items ?? [];
  const invitations = useMemo(
    () => (canManage ? (invitationsQuery.data?.items ?? []) : []),
    [canManage, invitationsQuery.data],
  );

  const unitById = useMemo(() => new Map(units.map((unit) => [unit.id, unit])), [units]);
  const propertyById = useMemo(
    () => new Map(properties.map((property) => [property.id, property])),
    [properties],
  );
  const paymentsByLeaseId = useMemo(() => {
    const map = new Map<number, Payment[]>();
    for (const payment of paymentsQuery.data?.items ?? []) {
      const list = map.get(payment.leaseId);
      if (list) list.push(payment);
      else map.set(payment.leaseId, [payment]);
    }
    return map;
  }, [paymentsQuery.data]);

  const activeLease = activeLeases[0] ?? null;
  const primaryLease = activeLease ?? leases[0] ?? null;
  const activeRent = activeLeases.reduce((sum, lease) => sum + lease.monthlyRent, 0);

  const latestInvitation = useMemo(() => {
    return [...invitations].sort(
      (a, b) => new Date(b.createdAtUtc).getTime() - new Date(a.createdAtUtc).getTime(),
    )[0];
  }, [invitations]);

  const portalStatus = useMemo((): {
    label: string;
    variant: "success" | "warning" | "destructive" | "secondary";
  } => {
    if (!canManage) return { label: "Portal status restricted", variant: "secondary" };
    if (!latestInvitation) return { label: "Not invited", variant: "secondary" };
    if (latestInvitation.status === "Accepted") {
      return { label: "Portal active", variant: "success" };
    }
    if (latestInvitation.status === "Pending") {
      return { label: "Invitation pending", variant: "warning" };
    }
    if (latestInvitation.status === "Expired") {
      return { label: "Invitation expired", variant: "destructive" };
    }
    return { label: "Invitation revoked", variant: "secondary" };
  }, [canManage, latestInvitation]);

  const setTab = (next: string) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("tab", resolveTab(next));
    setSearchParams(nextParams, { replace: true });
  };

  if (!validId) return <NotFoundCard />;

  if (tenantQuery.isLoading) {
    return <DetailLoadingSkeleton />;
  }

  if (tenantQuery.isError) {
    if (isNotFoundError(tenantQuery.error)) return <NotFoundCard />;
    return (
      <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
        <Card className="mx-auto max-w-xl">
          <CardHeader>
            <h1 className="font-display text-2xl font-medium tracking-tight">
              Unable to load tenant
            </h1>
            <CardDescription role="alert">
              {getErrorMessage(tenantQuery.error, "The tenant could not be loaded.")}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => void tenantQuery.refetch()}>
              Try again
            </Button>
            <Button asChild variant="secondary">
              <Link to="/tenants">Back to tenants</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const tenant = tenantQuery.data;
  if (!tenant) return <NotFoundCard />;

  const fullName = `${tenant.firstName} ${tenant.lastName}`;

  const leaseUnitLabel = (lease: Lease) => {
    if (lease.propertyName && lease.unitNumber) {
      return `${lease.propertyName} · Unit ${lease.unitNumber}`;
    }
    const unit = unitById.get(lease.unitId);
    const unitNumber = lease.unitNumber ?? unit?.unitNumber;
    const property = unit ? propertyById.get(unit.propertyId) : undefined;
    const propertyName =
      lease.propertyName ?? property?.name ?? (unit ? `Property #${unit.propertyId}` : undefined);
    if (propertyName && unitNumber) return `${propertyName} · Unit ${unitNumber}`;
    if (unitNumber) return `Unit ${unitNumber}`;
    return `Unit #${lease.unitId}`;
  };

  const activeUnitLabel = (lease: Lease | null) =>
    lease ? leaseUnitLabel(lease) : "No active lease";

  const openEdit = () => {
    setTenantForm({
      firstName: tenant.firstName,
      lastName: tenant.lastName,
      email: tenant.email,
      phone: tenant.phone ?? "",
    });
    setTenantError("");
    setSheet("edit");
  };

  const openPayment = () => {
    const chosenLease = activeLease ?? leases[0] ?? null;
    setSelectedLeaseId(chosenLease?.id ?? 0);
    setPaymentForm({
      ...emptyPaymentForm,
      amount: chosenLease?.monthlyRent ?? emptyPaymentForm.amount,
    });
    setPaidOn(todayInputValue());
    setPaymentError("");
    setSheet("payment");
  };

  const closeSheet = () => {
    setSheet(null);
    setTenantError("");
    setPaymentError("");
  };

  const submitTenant = async (event: React.FormEvent) => {
    event.preventDefault();
    setTenantError("");
    try {
      await updateTenant({ id: tenant.id, body: tenantForm }).unwrap();
      dispatch(toastAdded("Tenant saved", "success"));
      closeSheet();
    } catch (error) {
      setTenantError(getErrorMessage(error, "Failed to save tenant."));
    }
  };

  const effectiveLeaseId = selectedLeaseId || primaryLease?.id || 0;

  const submitPayment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!effectiveLeaseId) {
      setPaymentError("This tenant has no lease to record a payment against.");
      return;
    }
    setPaymentError("");
    try {
      const paidOnUtc = paidOn && paidOn !== todayInputValue() ? `${paidOn}T00:00:00Z` : undefined;
      await createPayment({
        leaseId: effectiveLeaseId,
        amount: paymentForm.amount,
        method: paymentForm.method,
        reference: paymentForm.reference || undefined,
        notes: paymentForm.notes || undefined,
        paidOnUtc,
      }).unwrap();
      dispatch(toastAdded("Payment recorded", "success"));
      closeSheet();
    } catch (error) {
      setPaymentError(getErrorMessage(error, "Failed to record payment."));
    }
  };

  const leaseColumns: DataTableColumn<Lease>[] = [
    {
      id: "lease",
      header: "Lease",
      cell: (lease) => (
        <div className="min-w-0">
          <p className="font-medium text-ink">
            <HubLink
              entity="lease"
              id={lease.id}
              className="rounded-sm font-medium text-brand hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
            >
              Lease #{lease.id}
            </HubLink>
          </p>
          <p className="text-xs text-muted">{leaseUnitLabel(lease)}</p>
        </div>
      ),
    },
    {
      id: "term",
      header: "Lease term",
      hideOnMobile: true,
      cell: (lease) => (
        <span>
          {formatUtcDate(lease.startDateUtc)} – {formatUtcDate(lease.endDateUtc)}
        </span>
      ),
    },
    {
      id: "rent",
      header: "Monthly rent",
      align: "right",
      cell: (lease) => formatCurrency(lease.monthlyRent),
    },
    {
      id: "deposit",
      header: "Deposit",
      hideOnMobile: true,
      align: "right",
      cell: (lease) => formatCurrency(lease.securityDeposit),
    },
    {
      id: "status",
      header: "Status",
      cell: (lease) => (
        <Badge variant={lease.isActive ? "success" : "secondary"}>
          {lease.isActive ? "Active" : "Inactive"}
        </Badge>
      ),
    },
  ];

  const maintenanceColumns: DataTableColumn<MaintenanceItem>[] = [
    {
      id: "request",
      header: "Request",
      cell: (item) => (
        <div className="min-w-0">
          <p className="font-medium text-ink">{item.title}</p>
          {item.description ? (
            <p className="line-clamp-1 text-xs text-muted">{item.description}</p>
          ) : null}
        </div>
      ),
    },
    {
      id: "property",
      header: "Property / unit",
      hideOnMobile: true,
      cell: (item) => {
        const unit = item.unitId ? unitById.get(item.unitId) : undefined;
        const property = propertyById.get(item.propertyId);
        const propertyLabel = property ? property.name : `Property #${item.propertyId}`;
        return item.unitId
          ? `${propertyLabel} · ${unit ? `Unit ${unit.unitNumber}` : `Unit #${item.unitId}`}`
          : propertyLabel;
      },
    },
    {
      id: "priority",
      header: "Priority",
      cell: (item) => (
        <Badge
          variant={
            item.priority >= 4 ? "destructive" : item.priority === 3 ? "warning" : "secondary"
          }
        >
          {maintenancePriorityLabel(item.priority)}
        </Badge>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (item) => (
        <Badge variant={item.status >= 4 ? "success" : item.status === 2 ? "warning" : "secondary"}>
          {maintenanceStatusLabel(item.status)}
        </Badge>
      ),
    },
    {
      id: "created",
      header: "Created",
      hideOnMobile: true,
      cell: (item) => formatUtcDate(item.createdAtUtc),
    },
  ];

  const documentColumns: DataTableColumn<LeaseAgreement>[] = [
    {
      id: "agreement",
      header: "Agreement",
      cell: (agreement) => (
        <div className="min-w-0">
          <p className="font-medium text-ink">
            Agreement #{agreement.id} · v{agreement.version}
          </p>
          <p className="text-xs text-muted">
            {agreement.propertyName} · Unit {agreement.unitNumber}
          </p>
        </div>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (agreement) => (
        <Badge variant={agreementBadgeVariant(agreement.status)}>
          {agreementStatusLabel(agreement.status)}
        </Badge>
      ),
    },
    {
      id: "rent",
      header: "Monthly rent",
      align: "right",
      cell: (agreement) => formatCurrency(agreement.monthlyRent),
    },
    {
      id: "term",
      header: "Lease term",
      hideOnMobile: true,
      cell: (agreement) => (
        <span>
          {formatUtcDate(agreement.startDateUtc)} – {formatUtcDate(agreement.endDateUtc)}
        </span>
      ),
    },
    {
      id: "created",
      header: "Created",
      hideOnMobile: true,
      cell: (agreement) => formatUtcDate(agreement.createdAtUtc),
    },
  ];

  const invitationColumns: DataTableColumn<TenantInvitation>[] = [
    {
      id: "email",
      header: "Email",
      cell: (invitation) => invitation.email,
    },
    {
      id: "status",
      header: "Status",
      cell: (invitation) => (
        <Badge variant={invitationBadgeVariant(invitation.status)}>{invitation.status}</Badge>
      ),
    },
    {
      id: "created",
      header: "Created",
      cell: (invitation) => formatUtcDate(invitation.createdAtUtc),
    },
    {
      id: "expires",
      header: "Expires",
      cell: (invitation) => formatUtcDate(invitation.expiresAtUtc),
    },
  ];

  return (
    <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
      <Breadcrumb className="mb-4">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link to="/tenants">Tenants</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{fullName}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <Card className="mb-6">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <UserAvatar name={fullName} seed={tenant.email} size="lg" />
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-2xl font-medium tracking-tight">{fullName}</h1>
                  <Badge variant="secondary">Tenant #{tenant.id}</Badge>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={activeLease ? "success" : "secondary"}>
                    <Building2 className="h-3 w-3" aria-hidden="true" />
                    {activeUnitLabel(activeLease)}
                  </Badge>
                  <Badge variant={portalStatus.variant}>{portalStatus.label}</Badge>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                  <a
                    href={`mailto:${tenant.email}`}
                    className="inline-flex items-center gap-1.5 rounded-sm text-brand hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                  >
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    {tenant.email}
                  </a>
                  {tenant.phone ? (
                    <a
                      href={`tel:${tenant.phone}`}
                      className="inline-flex items-center gap-1.5 rounded-sm text-brand hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                    >
                      <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                      {tenant.phone}
                    </a>
                  ) : (
                    <span className="text-muted">No phone on file</span>
                  )}
                  <span>Joined {formatUtcDate(tenant.createdAt)}</span>
                </div>
              </div>
            </div>
            <RoleGate allow={["Admin", "Manager"]}>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" onClick={openEdit}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  Edit Tenant
                </Button>
                <Button type="button" variant="secondary" onClick={() => setNewLeaseOpen(true)}>
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  New Lease
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={leases.length === 0}
                  onClick={() => setChargeOpen(true)}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add Charge
                </Button>
                <Button type="button" onClick={openPayment}>
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                  Record Payment
                </Button>
              </div>
            </RoleGate>
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-lg border border-line bg-surface-muted/50 p-4">
              <dt className="text-xs font-medium tracking-wide text-muted uppercase">
                Monthly rent
              </dt>
              <dd className="mt-1">
                <span className="block text-2xl font-semibold tabular-nums text-ink">
                  {formatCurrency(activeRent)}
                </span>
                <span className="block text-xs text-muted">
                  {activeLeases.length} active lease{activeLeases.length === 1 ? "" : "s"}
                </span>
              </dd>
            </div>
            <TenantPaymentSummary
              leases={activeLeases}
              paymentsByLeaseId={paymentsByLeaseId}
              isLoading={paymentsQuery.isLoading}
              isError={paymentsQuery.isError}
            />
            <div className="rounded-lg border border-line bg-surface-muted/50 p-4">
              <dt className="text-xs font-medium tracking-wide text-muted uppercase">
                Invitation / portal
              </dt>
              <dd className="mt-2">
                <Badge variant={portalStatus.variant}>{portalStatus.label}</Badge>
                <span className="mt-1 block text-xs text-muted">
                  {latestInvitation
                    ? `Latest invitation ${formatUtcDate(latestInvitation.createdAtUtc)}`
                    : canManage
                      ? "No invitations sent yet"
                      : "Managed by Admin or Manager"}
                </span>
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Tabs value={activeTab} onValueChange={setTab}>
        <TabsList aria-label="Tenant sections" className="max-w-full overflow-x-auto">
          <TabsTrigger value="overview">Overview &amp; Leases</TabsTrigger>
          <TabsTrigger value="payments">Payment Ledger</TabsTrigger>
          <TabsTrigger value="maintenance">Maintenance Requests</TabsTrigger>
          <TabsTrigger value="documents">Documents &amp; Agreements</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <div className="space-y-4">
            <DataTable
              title="Leases"
              tableLabel="Tenant leases"
              columns={leaseColumns}
              data={leases}
              isLoading={leasesQuery.isLoading}
              isError={leasesQuery.isError}
              errorMessage="Failed to load leases."
              onRetry={() => void leasesQuery.refetch()}
              emptyTitle="No leases yet"
              emptyDescription="Lease agreements for this tenant will appear here."
            />
            <Card>
              <CardHeader>
                <h2 className="font-display text-lg font-medium tracking-tight">Tenant overview</h2>
              </CardHeader>
              <CardContent>
                <dl className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <dt className="text-xs font-medium tracking-wide text-muted uppercase">
                      Total leases
                    </dt>
                    <dd className="mt-1 text-lg font-semibold tabular-nums text-ink">
                      {leases.length}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium tracking-wide text-muted uppercase">
                      Active leases
                    </dt>
                    <dd className="mt-1 text-lg font-semibold tabular-nums text-ink">
                      {activeLeases.length}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium tracking-wide text-muted uppercase">
                      Current property
                    </dt>
                    <dd className="mt-1 text-sm text-ink">{activeUnitLabel(activeLease)}</dd>
                  </div>
                </dl>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="payments">
          <section className="panel min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
              <h2 className="text-sm font-semibold tracking-wide text-ink-soft">Payment ledger</h2>
              <span className="text-xs text-muted">
                {leases.length} lease{leases.length === 1 ? "" : "s"}
              </span>
            </div>
            {leasesQuery.isLoading ? (
              <p role="status" className="p-5 text-sm text-muted">
                Loading leases…
              </p>
            ) : leasesQuery.isError ? (
              <div role="alert" className="flex items-center gap-3 p-5 text-sm text-danger">
                Failed to load leases.
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void leasesQuery.refetch()}
                >
                  Retry loading
                </Button>
              </div>
            ) : leases.length === 0 ? (
              <p className="p-5 text-sm text-muted">No leases or payments yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table aria-label="Tenant payment ledger" className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-line bg-surface-muted/60 text-muted">
                      <th scope="col" className="px-4 py-2 font-medium">
                        Payment
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium">
                        Lease
                      </th>
                      <th scope="col" className="px-4 py-2 text-right font-medium">
                        Amount
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium">
                        Paid on
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium">
                        Method
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium">
                        Reference / notes
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {paymentsQuery.isLoading ? (
                      <tr>
                        <td colSpan={6} className="py-4 text-sm text-muted">
                          Loading payments…
                        </td>
                      </tr>
                    ) : paymentsQuery.isError ? (
                      <tr>
                        <td colSpan={6} className="py-4 text-sm text-danger">
                          <span role="alert">Failed to load payments.</span>{" "}
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => void paymentsQuery.refetch()}
                          >
                            Retry
                          </Button>
                        </td>
                      </tr>
                    ) : (
                      leases.map((lease) => {
                        const payments = paymentsByLeaseId.get(lease.id) ?? [];
                        if (payments.length === 0) {
                          return (
                            <tr key={lease.id}>
                              <td colSpan={6} className="py-4 text-sm text-muted">
                                No payments recorded for Lease #{lease.id}.
                              </td>
                            </tr>
                          );
                        }
                        return payments.map((payment) => (
                          <tr key={payment.id} className="border-b border-line/70">
                            <td className="py-2 pr-4 font-medium text-ink">
                              Payment #{payment.id}
                            </td>
                            <td className="py-2 pr-4">Lease #{lease.id}</td>
                            <td className="py-2 pr-4 text-right tabular-nums">
                              {formatCurrency(payment.amount)}
                            </td>
                            <td className="py-2 pr-4">{formatUtcDate(payment.paidOnUtc)}</td>
                            <td className="py-2 pr-4">{paymentMethodLabel(payment.method)}</td>
                            <td className="py-2 text-muted">
                              {[payment.reference, payment.notes].filter(Boolean).join(" • ") ||
                                "—"}
                              <span className="block text-xs">{leaseUnitLabel(lease)}</span>
                            </td>
                          </tr>
                        ));
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </TabsContent>

        <TabsContent value="maintenance">
          <DataTable
            title="Maintenance requests"
            tableLabel="Tenant maintenance requests"
            columns={maintenanceColumns}
            data={maintenance}
            isLoading={maintenanceQuery.isLoading}
            isError={maintenanceQuery.isError}
            errorMessage="Failed to load maintenance requests."
            onRetry={() => void maintenanceQuery.refetch()}
            emptyTitle="No maintenance requests"
            emptyDescription="Requests submitted by or linked to this tenant will appear here."
          />
        </TabsContent>

        <TabsContent value="documents">
          <div className="space-y-4">
            <DataTable
              title="Documents & agreements"
              tableLabel="Tenant documents and agreements"
              columns={documentColumns}
              data={documents}
              isLoading={documentsQuery.isLoading}
              isError={documentsQuery.isError}
              errorMessage="Failed to load documents and agreements."
              onRetry={() => void documentsQuery.refetch()}
              emptyTitle="No agreements yet"
              emptyDescription="Generated lease agreements for this tenant will appear here."
            />
            <RoleGate allow={["Admin", "Manager"]}>
              <DataTable
                title="Invitation history"
                tableLabel="Tenant invitation history"
                columns={invitationColumns}
                data={invitations}
                isLoading={invitationsQuery.isLoading}
                isError={invitationsQuery.isError}
                errorMessage="Failed to load invitations."
                onRetry={() => void invitationsQuery.refetch()}
                emptyTitle="No invitations sent"
                emptyDescription="Invite this tenant from the Invitations page to create a portal account."
              />
            </RoleGate>
          </div>
        </TabsContent>
      </Tabs>

      <RoleGate allow={["Admin", "Manager"]}>
        <FormSheet
          open={sheet === "edit"}
          title="Edit tenant"
          description="Tenant details"
          onClose={closeSheet}
        >
          <form onSubmit={submitTenant}>
            <TenantFields form={tenantForm} setForm={setTenantForm} />
            {tenantError ? (
              <p role="alert" className="mt-3 text-sm text-danger">
                {tenantError}
              </p>
            ) : null}
            <div className="form-actions">
              <Button variant="secondary" type="button" onClick={closeSheet}>
                Cancel
              </Button>
              <Button type="submit" disabled={updatingTenant}>
                {updatingTenant ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </form>
        </FormSheet>

        <FormSheet
          open={sheet === "payment"}
          title="Record payment"
          description="Record a payment against a tenant lease"
          onClose={closeSheet}
        >
          <form onSubmit={submitPayment}>
            {leases.length === 0 && !leasesQuery.isLoading ? (
              <p
                role="alert"
                className="mb-3 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning-dark"
              >
                This tenant has no lease to record a payment against.
              </p>
            ) : null}
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 field">
                <label htmlFor="detail-payment-lease" className="field-label">
                  Lease
                </label>
                <select
                  id="detail-payment-lease"
                  className="field-input"
                  value={effectiveLeaseId}
                  disabled={leases.length === 0}
                  onChange={(event) => setSelectedLeaseId(Number(event.target.value))}
                >
                  {leases.length === 0 ? <option value={0}>No leases available</option> : null}
                  {leases.map((lease) => (
                    <option key={lease.id} value={lease.id}>
                      Lease #{lease.id} — {leaseUnitLabel(lease)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="detail-payment-amount" className="field-label">
                  Amount (USD)
                </label>
                <input
                  id="detail-payment-amount"
                  className="field-input"
                  type="number"
                  min={0.01}
                  step="0.01"
                  value={paymentForm.amount}
                  onChange={(event) =>
                    setPaymentForm({ ...paymentForm, amount: Number(event.target.value) })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="detail-payment-paid-on" className="field-label">
                  Paid on
                </label>
                <input
                  id="detail-payment-paid-on"
                  className="field-input"
                  type="date"
                  max={todayInputValue()}
                  value={paidOn}
                  onChange={(event) => setPaidOn(event.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="detail-payment-method" className="field-label">
                  Method
                </label>
                <select
                  id="detail-payment-method"
                  className="field-input"
                  value={paymentForm.method}
                  onChange={(event) =>
                    setPaymentForm({ ...paymentForm, method: Number(event.target.value) })
                  }
                >
                  {Object.entries(paymentMethodLabels).map(([value, name]) => (
                    <option key={value} value={Number(value)}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="detail-payment-ref" className="field-label">
                  Reference (optional)
                </label>
                <input
                  id="detail-payment-ref"
                  className="field-input"
                  placeholder="e.g., NEFT-9485"
                  value={paymentForm.reference}
                  onChange={(event) =>
                    setPaymentForm({ ...paymentForm, reference: event.target.value })
                  }
                />
              </div>
              <div className="col-span-2 field">
                <label htmlFor="detail-payment-notes" className="field-label">
                  Notes (optional)
                </label>
                <input
                  id="detail-payment-notes"
                  className="field-input"
                  placeholder="Add a note"
                  value={paymentForm.notes}
                  onChange={(event) =>
                    setPaymentForm({ ...paymentForm, notes: event.target.value })
                  }
                />
              </div>
            </div>
            {paymentError ? (
              <p role="alert" className="mt-3 text-sm text-danger">
                {paymentError}
              </p>
            ) : null}
            <div className="form-actions">
              <Button variant="secondary" type="button" onClick={closeSheet}>
                Cancel
              </Button>
              <Button type="submit" disabled={creatingPayment || !effectiveLeaseId}>
                {creatingPayment ? "Saving..." : "Save Payment"}
              </Button>
            </div>
          </form>
        </FormSheet>

        <NewLeaseDrawer
          open={newLeaseOpen}
          onClose={() => setNewLeaseOpen(false)}
          defaultTenantId={tenant.id}
        />

        <AddChargeDrawer
          open={chargeOpen}
          onClose={() => setChargeOpen(false)}
          leases={leases}
          defaultLeaseId={primaryLease?.id ?? 0}
        />
      </RoleGate>
    </div>
  );
}
