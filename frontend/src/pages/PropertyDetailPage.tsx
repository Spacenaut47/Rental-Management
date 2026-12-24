import { useMemo, useState } from "react";
import HubLink from "../components/hub/HubLink";
import { NewLeaseDrawer, RecordPaymentDrawer } from "../components/hub/QuickCreateDrawers";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { Building2, DoorOpen, FileText, Pencil, Plus, Wallet } from "lucide-react";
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
import { formatCurrency } from "../lib/currency";
import { formatUtcDate } from "../lib/dates";
import { entityCode } from "../lib/entityCodes";
import { getErrorMessage } from "../lib/errors";
import {
  maintenancePriorityLabel,
  maintenanceStatusLabel,
  paymentMethodLabel,
} from "../lib/labels";
import {
  useGetPropertyQuery,
  useUpdatePropertyMutation,
} from "../services/endpoints/propertiesApi";
import { useListUnitsQuery, useCreateUnitMutation } from "../services/endpoints/unitsApi";
import type { Unit, UnitCreate } from "../services/endpoints/unitsApi";
import { useListLeasesQuery } from "../services/endpoints/leasesApi";
import type { Lease } from "../services/endpoints/leasesApi";
import {
  useListMaintenanceQuery,
  type MaintenanceItem,
} from "../services/endpoints/maintenanceApi";
import { useListTenantsQuery } from "../services/endpoints/tenantsApi";
import { useListPaymentsForLeaseQuery } from "../services/endpoints/paymentsApi";
import type { PropertyCreate } from "../types/property";

const tabValues = ["units", "leases", "maintenance", "financial"] as const;
type TabValue = (typeof tabValues)[number];

function resolveTab(value: string | null): TabValue {
  return tabValues.includes(value as TabValue) ? (value as TabValue) : "units";
}

function isNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    (error as { status?: unknown }).status === 404
  );
}

const emptyPropertyForm: PropertyCreate = {
  name: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  zip: "",
  country: "",
  description: "",
};

const emptyUnitForm: UnitCreate = {
  propertyId: 0,
  unitNumber: "",
  bedrooms: 0,
  bathrooms: 0,
  rent: 0,
  sizeSqFt: 0,
};

function PropertyFields({
  form,
  setForm,
}: {
  form: PropertyCreate;
  setForm: (next: PropertyCreate) => void;
}) {
  const update = (key: keyof PropertyCreate, value: string) => setForm({ ...form, [key]: value });

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="col-span-2 field">
        <label htmlFor="detail-prop-name" className="field-label">
          Name
        </label>
        <input
          id="detail-prop-name"
          className="field-input"
          value={form.name}
          onChange={(event) => update("name", event.target.value)}
          required
        />
      </div>
      <div className="col-span-2 field">
        <label htmlFor="detail-prop-addr1" className="field-label">
          Address Line 1
        </label>
        <input
          id="detail-prop-addr1"
          className="field-input"
          value={form.addressLine1}
          onChange={(event) => update("addressLine1", event.target.value)}
          required
        />
      </div>
      <div className="col-span-2 field">
        <label htmlFor="detail-prop-addr2" className="field-label">
          Address Line 2 (optional)
        </label>
        <input
          id="detail-prop-addr2"
          className="field-input"
          value={form.addressLine2 ?? ""}
          onChange={(event) => update("addressLine2", event.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="detail-prop-city" className="field-label">
          City
        </label>
        <input
          id="detail-prop-city"
          className="field-input"
          value={form.city}
          onChange={(event) => update("city", event.target.value)}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="detail-prop-state" className="field-label">
          State
        </label>
        <input
          id="detail-prop-state"
          className="field-input"
          value={form.state}
          onChange={(event) => update("state", event.target.value)}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="detail-prop-zip" className="field-label">
          ZIP / Postal
        </label>
        <input
          id="detail-prop-zip"
          className="field-input"
          value={form.zip}
          onChange={(event) => update("zip", event.target.value)}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="detail-prop-country" className="field-label">
          Country
        </label>
        <input
          id="detail-prop-country"
          className="field-input"
          value={form.country}
          onChange={(event) => update("country", event.target.value)}
          required
        />
      </div>
      <div className="col-span-2 field">
        <label htmlFor="detail-prop-desc" className="field-label">
          Description (optional)
        </label>
        <textarea
          id="detail-prop-desc"
          className="field-input"
          value={form.description ?? ""}
          onChange={(event) => update("description", event.target.value)}
        />
      </div>
    </div>
  );
}

function UnitFields({ form, setForm }: { form: UnitCreate; setForm: (next: UnitCreate) => void }) {
  const update = <K extends keyof UnitCreate>(key: K, value: UnitCreate[K]) =>
    setForm({ ...form, [key]: value });

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="col-span-2 field">
        <label htmlFor="detail-unit-number" className="field-label">
          Unit Number
        </label>
        <input
          id="detail-unit-number"
          className="field-input"
          value={form.unitNumber}
          onChange={(event) => update("unitNumber", event.target.value)}
          placeholder="e.g., 2A"
          required
        />
      </div>
      <div className="field">
        <label htmlFor="detail-unit-bedrooms" className="field-label">
          Bedrooms
        </label>
        <input
          id="detail-unit-bedrooms"
          className="field-input"
          type="number"
          min={0}
          value={form.bedrooms}
          onChange={(event) => update("bedrooms", Number(event.target.value))}
        />
      </div>
      <div className="field">
        <label htmlFor="detail-unit-bathrooms" className="field-label">
          Bathrooms
        </label>
        <input
          id="detail-unit-bathrooms"
          className="field-input"
          type="number"
          min={0}
          value={form.bathrooms}
          onChange={(event) => update("bathrooms", Number(event.target.value))}
        />
      </div>
      <div className="field">
        <label htmlFor="detail-unit-rent" className="field-label">
          Monthly Rent (USD)
        </label>
        <input
          id="detail-unit-rent"
          className="field-input"
          type="number"
          min={0}
          step="0.01"
          value={form.rent}
          onChange={(event) => update("rent", Number(event.target.value))}
        />
      </div>
      <div className="field">
        <label htmlFor="detail-unit-size" className="field-label">
          Size (sqft)
        </label>
        <input
          id="detail-unit-size"
          className="field-input"
          type="number"
          min={0}
          value={form.sizeSqFt}
          onChange={(event) => update("sizeSqFt", Number(event.target.value))}
        />
      </div>
    </div>
  );
}

function LeasePaymentSummary({ leaseId }: { leaseId: number }) {
  const { data, isLoading, isError } = useListPaymentsForLeaseQuery({ leaseId, pageSize: 200 });
  if (isLoading) return <span className="text-muted">Loading…</span>;
  if (isError) return <span className="text-muted">—</span>;
  const payments = data?.items ?? [];
  if (payments.length === 0) return <span className="text-muted">No payments</span>;
  const total = payments.reduce((sum, payment) => sum + payment.amount, 0);
  return (
    <div className="min-w-0">
      <p className="font-medium tabular-nums text-ink">{formatCurrency(total)}</p>
      <p className="text-xs text-muted">
        across {payments.length} payment{payments.length === 1 ? "" : "s"}
        {payments[0] ? ` · latest ${paymentMethodLabel(payments[0].method)}` : ""}
      </p>
    </div>
  );
}

function DetailLoadingSkeleton() {
  return (
    <div className="w-full px-4 py-6 sm:px-6 lg:px-8" role="status">
      <span className="sr-only">Loading property…</span>
      <Skeleton className="mb-4 h-4 w-40" />
      <Card className="mb-6 space-y-4 p-5">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-80 max-w-full" />
        <div className="grid gap-4 pt-2 sm:grid-cols-3">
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
              <Link to="/properties">Properties</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Property not found</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <h1 className="font-display text-2xl font-medium tracking-tight">Property not found</h1>
          <CardDescription>
            The property you are looking for does not exist or may have been removed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild>
            <Link to="/properties">Back to properties</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

export default function PropertyDetailPage() {
  const dispatch = useAppDispatch();
  const role = useAppSelector((state) => state.auth.user?.role);
  const canManage = role === "Admin" || role === "Manager";
  const params = useParams<{ id: string }>();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = resolveTab(searchParams.get("tab"));

  const rawId = params.id ?? location.pathname.split("/").filter(Boolean)[1] ?? "";
  const propertyId = /^\d+$/.test(rawId) ? Number(rawId) : 0;
  const validId = propertyId > 0;

  const propertyQuery = useGetPropertyQuery(propertyId, { skip: !validId });
  const unitsQuery = useListUnitsQuery({ propertyId, pageSize: 200 }, { skip: !validId });
  const leasesQuery = useListLeasesQuery({ pageSize: 200 }, { skip: !validId });
  const tenantsQuery = useListTenantsQuery({ pageSize: 200 }, { skip: !validId });
  const maintenanceQuery = useListMaintenanceQuery(
    { propertyId, pageSize: 200 },
    { skip: !validId },
  );

  const [updateProperty, { isLoading: updatingProperty }] = useUpdatePropertyMutation();
  const [createUnit, { isLoading: creatingUnit }] = useCreateUnitMutation();

  const [sheet, setSheet] = useState<"edit" | "addUnit" | null>(null);
  const [newLeaseUnitId, setNewLeaseUnitId] = useState<number | undefined>(undefined);
  const [newLeaseOpen, setNewLeaseOpen] = useState(false);
  const [paymentLeaseId, setPaymentLeaseId] = useState<number | null>(null);
  const [propertyForm, setPropertyForm] = useState<PropertyCreate>(emptyPropertyForm);
  const [unitForm, setUnitForm] = useState<UnitCreate>(emptyUnitForm);
  const [propertyError, setPropertyError] = useState("");
  const [unitError, setUnitError] = useState("");

  const units = useMemo(() => unitsQuery.data?.items ?? [], [unitsQuery.data]);
  const tenants = useMemo(() => tenantsQuery.data?.items ?? [], [tenantsQuery.data]);
  const maintenance = maintenanceQuery.data?.items ?? [];
  const unitById = useMemo(() => new Map(units.map((unit) => [unit.id, unit])), [units]);
  const tenantById = useMemo(
    () => new Map(tenants.map((tenant) => [tenant.id, tenant])),
    [tenants],
  );

  const propertyLeases = useMemo(() => {
    const unitIds = new Set(units.map((unit) => unit.id));
    return (leasesQuery.data?.items ?? []).filter((lease) => unitIds.has(lease.unitId));
  }, [leasesQuery.data, units]);

  const activeLeases = useMemo(
    () => propertyLeases.filter((lease) => lease.isActive),
    [propertyLeases],
  );
  const occupiedUnitIds = useMemo(
    () => new Set(activeLeases.map((lease) => lease.unitId)),
    [activeLeases],
  );
  const occupiedUnits = units.filter((unit) => unit.isOccupied || occupiedUnitIds.has(unit.id));
  const occupancyPercent =
    units.length === 0 ? 0 : Math.round((occupiedUnits.length / units.length) * 100);
  const monthlyRentRoll = activeLeases.reduce((sum, lease) => sum + lease.monthlyRent, 0);

  const setTab = (next: string) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("tab", resolveTab(next));
    setSearchParams(nextParams, { replace: true });
  };

  if (!validId) return <NotFoundCard />;

  if (propertyQuery.isLoading) {
    return <DetailLoadingSkeleton />;
  }

  if (propertyQuery.isError) {
    if (isNotFoundError(propertyQuery.error)) return <NotFoundCard />;
    return (
      <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
        <Card className="mx-auto max-w-xl">
          <CardHeader>
            <h1 className="font-display text-2xl font-medium tracking-tight">
              Unable to load property
            </h1>
            <CardDescription role="alert">
              {getErrorMessage(propertyQuery.error, "The property could not be loaded.")}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => void propertyQuery.refetch()}>
              Try again
            </Button>
            <Button asChild variant="secondary">
              <Link to="/properties">Back to properties</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const property = propertyQuery.data;
  if (!property) return <NotFoundCard />;

  const fullAddress = [
    property.addressLine1,
    property.addressLine2,
    `${property.city}, ${property.state} ${property.zip}`,
    property.country,
  ]
    .filter(Boolean)
    .join(", ");

  const openEdit = () => {
    setPropertyForm({
      name: property.name,
      description: property.description ?? "",
      addressLine1: property.addressLine1,
      addressLine2: property.addressLine2 ?? "",
      city: property.city,
      state: property.state,
      zip: property.zip,
      country: property.country,
    });
    setPropertyError("");
    setSheet("edit");
  };

  const openAddUnit = () => {
    setUnitForm({ ...emptyUnitForm, propertyId: property.id });
    setUnitError("");
    setSheet("addUnit");
  };

  const closeSheet = () => {
    setSheet(null);
    setPropertyError("");
    setUnitError("");
  };

  const submitProperty = async (event: React.FormEvent) => {
    event.preventDefault();
    setPropertyError("");
    try {
      await updateProperty({ id: property.id, body: propertyForm }).unwrap();
      dispatch(toastAdded("Property saved", "success"));
      closeSheet();
    } catch (error) {
      setPropertyError(getErrorMessage(error, "Failed to save property."));
    }
  };

  const submitUnit = async (event: React.FormEvent) => {
    event.preventDefault();
    setUnitError("");
    try {
      await createUnit({ ...unitForm, propertyId: property.id }).unwrap();
      dispatch(toastAdded("Unit created", "success"));
      closeSheet();
    } catch (error) {
      setUnitError(getErrorMessage(error, "Failed to save unit."));
    }
  };

  const tenantLabel = (tenantId: number) => {
    const tenant = tenantById.get(tenantId);
    return tenant ? `${tenant.firstName} ${tenant.lastName}` : `Tenant #${tenantId}`;
  };

  const unitLabel = (unitId: number) => {
    const unit = unitById.get(unitId);
    return unit ? `Unit #${unit.id} — ${unit.unitNumber}` : `Unit #${unitId}`;
  };

  const unitColumns: DataTableColumn<Unit>[] = [
    {
      id: "unit",
      header: "Unit",
      cell: (unit) => (
        <div className="min-w-0">
          <p className="font-medium text-ink">
            Unit #{unit.id} — {unit.unitNumber}
          </p>
          <p className="text-xs text-muted">
            {unit.bedrooms} br / {unit.bathrooms} ba • {unit.sizeSqFt} sqft
          </p>
        </div>
      ),
    },
    {
      id: "rent",
      header: "Rent",
      align: "right",
      cell: (unit) => formatCurrency(unit.rent),
    },
    {
      id: "status",
      header: "Status",
      cell: (unit) => {
        const occupied = unit.isOccupied || occupiedUnitIds.has(unit.id);
        return (
          <Badge variant={occupied ? "success" : "secondary"}>
            {occupied ? "Occupied" : "Vacant"}
          </Badge>
        );
      },
    },
    ...(canManage
      ? [
          {
            id: "actions",
            header: "Actions",
            align: "right" as const,
            cell: (unit: Unit) => {
              const occupied = unit.isOccupied || occupiedUnitIds.has(unit.id);
              if (occupied) return null;
              return (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`New lease for unit ${unit.unitNumber}`}
                  onClick={() => {
                    setNewLeaseUnitId(unit.id);
                    setNewLeaseOpen(true);
                  }}
                >
                  New lease
                </Button>
              );
            },
          },
        ]
      : []),
  ];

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
          <p className="text-xs text-muted">{unitLabel(lease.unitId)}</p>
        </div>
      ),
    },
    {
      id: "tenant",
      header: "Tenant",
      cell: (lease) => (
        <HubLink
          entity="tenant"
          id={lease.tenantId}
          className="rounded-sm font-medium text-brand hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
        >
          {tenantLabel(lease.tenantId)}
        </HubLink>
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
      id: "status",
      header: "Status",
      cell: () => <Badge variant="success">Active</Badge>,
    },
    ...(canManage
      ? [
          {
            id: "actions",
            header: "Actions",
            align: "right" as const,
            cell: (lease: Lease) => (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Record payment for ${lease.code ?? entityCode("Lease", lease.id)}`}
                onClick={() => setPaymentLeaseId(lease.id)}
              >
                <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                Record payment
              </Button>
            ),
          },
        ]
      : []),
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
      id: "unit",
      header: "Unit",
      hideOnMobile: true,
      cell: (item) => (item.unitId ? unitLabel(item.unitId) : "Property-wide"),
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

  const financialColumns: DataTableColumn<Lease>[] = [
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
          <p className="text-xs text-muted">
            {unitLabel(lease.unitId)} • {tenantLabel(lease.tenantId)}
          </p>
        </div>
      ),
    },
    {
      id: "rent",
      header: "Monthly rent",
      align: "right",
      cell: (lease) => formatCurrency(lease.monthlyRent),
    },
    {
      id: "payments",
      header: "Payments collected",
      align: "right",
      cell: (lease) => <LeasePaymentSummary leaseId={lease.id} />,
    },
  ];

  return (
    <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
      <Breadcrumb className="mb-4">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link to="/properties">Properties</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{property.name}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <Card className="mb-6">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl font-medium tracking-tight">
                  {property.name}
                </h1>
                <Badge variant="secondary">
                  <Building2 className="h-3 w-3" aria-hidden="true" />
                  Property #{property.id}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">{fullAddress}</p>
              {property.description ? (
                <p className="max-w-3xl text-sm text-muted">{property.description}</p>
              ) : null}
            </div>
            <RoleGate allow={["Admin", "Manager"]}>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" onClick={openEdit}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  Edit Property
                </Button>
                <Button type="button" variant="secondary" onClick={openAddUnit}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add Unit
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    setNewLeaseUnitId(undefined);
                    setNewLeaseOpen(true);
                  }}
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  New Lease
                </Button>
              </div>
            </RoleGate>
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-line bg-surface-muted/50 p-4">
              <dt className="text-xs font-medium tracking-wide text-muted uppercase">Occupancy</dt>
              <dd className="mt-1">
                <span className="block text-2xl font-semibold tabular-nums text-ink">
                  {occupancyPercent}%
                </span>
                <span className="block text-xs text-muted">
                  {occupiedUnits.length} of {units.length} unit{units.length === 1 ? "" : "s"}{" "}
                  occupied
                </span>
              </dd>
            </div>
            <div className="rounded-lg border border-line bg-surface-muted/50 p-4">
              <dt className="text-xs font-medium tracking-wide text-muted uppercase">
                Monthly rent roll
              </dt>
              <dd className="mt-1">
                <span className="block text-2xl font-semibold tabular-nums text-ink">
                  {formatCurrency(monthlyRentRoll)}
                </span>
                <span className="block text-xs text-muted">From active leases</span>
              </dd>
            </div>
            <div className="rounded-lg border border-line bg-surface-muted/50 p-4">
              <dt className="text-xs font-medium tracking-wide text-muted uppercase">
                Active leases
              </dt>
              <dd className="mt-1">
                <span className="block text-2xl font-semibold tabular-nums text-ink">
                  {activeLeases.length}
                </span>
                <span className="block text-xs text-muted">Currently in effect</span>
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Tabs value={activeTab} onValueChange={setTab}>
        <TabsList aria-label="Property sections" className="max-w-full overflow-x-auto">
          <TabsTrigger value="units">Units</TabsTrigger>
          <TabsTrigger value="leases">Active Leases</TabsTrigger>
          <TabsTrigger value="maintenance">Maintenance</TabsTrigger>
          <TabsTrigger value="financial">Financial Summary</TabsTrigger>
        </TabsList>

        <TabsContent value="units">
          <DataTable
            title="Units"
            tableLabel="Property units"
            columns={unitColumns}
            data={units}
            isLoading={unitsQuery.isLoading}
            isError={unitsQuery.isError}
            errorMessage="Failed to load units."
            onRetry={() => void unitsQuery.refetch()}
            emptyTitle="No units yet"
            emptyDescription="Add a unit to start tracking occupancy and rent for this property."
            emptyActionLabel={canManage ? "Add Unit" : undefined}
            onEmptyAction={canManage ? openAddUnit : undefined}
          />
        </TabsContent>

        <TabsContent value="leases">
          <DataTable
            title="Active leases"
            tableLabel="Property active leases"
            columns={leaseColumns}
            data={activeLeases}
            isLoading={leasesQuery.isLoading || unitsQuery.isLoading}
            isError={leasesQuery.isError}
            errorMessage="Failed to load leases."
            onRetry={() => void leasesQuery.refetch()}
            emptyTitle="No active leases"
            emptyDescription="Active leases for units in this property will appear here."
          />
        </TabsContent>

        <TabsContent value="maintenance">
          <DataTable
            title="Maintenance requests"
            tableLabel="Property maintenance requests"
            columns={maintenanceColumns}
            data={maintenance}
            isLoading={maintenanceQuery.isLoading}
            isError={maintenanceQuery.isError}
            errorMessage="Failed to load maintenance requests."
            onRetry={() => void maintenanceQuery.refetch()}
            emptyTitle="No maintenance requests"
            emptyDescription="Requests reported for this property will appear here."
          />
        </TabsContent>

        <TabsContent value="financial">
          <DataTable
            title="Lease financial summary"
            description={`${activeLeases.length} active lease${
              activeLeases.length === 1 ? "" : "s"
            } · ${formatCurrency(monthlyRentRoll)} monthly rent roll`}
            tableLabel="Property lease financial summary"
            columns={financialColumns}
            data={activeLeases}
            isLoading={leasesQuery.isLoading || unitsQuery.isLoading}
            isError={leasesQuery.isError}
            errorMessage="Failed to load financial summary."
            onRetry={() => void leasesQuery.refetch()}
            emptyTitle="No active lease financials"
            emptyDescription="Payments collected against active leases will appear here."
          />
        </TabsContent>
      </Tabs>

      <RoleGate allow={["Admin", "Manager"]}>
        <FormSheet
          open={sheet === "edit"}
          title="Edit property"
          description="Update property details"
          onClose={closeSheet}
        >
          <form onSubmit={submitProperty}>
            <PropertyFields form={propertyForm} setForm={setPropertyForm} />
            {propertyError ? (
              <p role="alert" className="mt-3 text-sm text-danger">
                {propertyError}
              </p>
            ) : null}
            <div className="form-actions">
              <Button variant="secondary" type="button" onClick={closeSheet}>
                Cancel
              </Button>
              <Button type="submit" disabled={updatingProperty}>
                {updatingProperty ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </form>
        </FormSheet>

        <FormSheet
          open={sheet === "addUnit"}
          title="Add unit"
          description={`Add a unit to ${property.name}`}
          onClose={closeSheet}
        >
          <form onSubmit={submitUnit}>
            <UnitFields form={unitForm} setForm={setUnitForm} />
            {unitError ? (
              <p role="alert" className="mt-3 text-sm text-danger">
                {unitError}
              </p>
            ) : null}
            <div className="form-actions">
              <Button variant="secondary" type="button" onClick={closeSheet}>
                Cancel
              </Button>
              <Button type="submit" disabled={creatingUnit}>
                {creatingUnit ? (
                  "Saving..."
                ) : (
                  <span className="inline-flex items-center gap-2">
                    <DoorOpen className="h-4 w-4" aria-hidden="true" />
                    Create Unit
                  </span>
                )}
              </Button>
            </div>
          </form>
        </FormSheet>

        <NewLeaseDrawer
          open={newLeaseOpen}
          onClose={() => setNewLeaseOpen(false)}
          defaultPropertyId={property.id}
          defaultUnitId={newLeaseUnitId}
        />

        <RecordPaymentDrawer
          open={paymentLeaseId !== null}
          onClose={() => setPaymentLeaseId(null)}
          leases={activeLeases}
          defaultLeaseId={paymentLeaseId ?? 0}
          lockLease
        />
      </RoleGate>
    </div>
  );
}
