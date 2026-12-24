import { useMemo } from "react";
import HubLink from "../hub/HubLink";
import { Building2, DoorOpen, Wrench } from "lucide-react";
import { formatCurrency } from "../../lib/currency";
import { cn } from "../../lib/utils";
import type { Lease } from "../../services/endpoints/leasesApi";
import type { Tenant } from "../../services/endpoints/tenantsApi";
import type { Unit } from "../../services/endpoints/unitsApi";
import Button from "../ui/Button";
import { Badge, type BadgeProps } from "../ui/badge";
import { Card, CardContent, CardHeader } from "../ui/card";
import { Skeleton } from "../ui/skeleton";

export type UnitAvailabilityStatus = "Occupied" | "Vacant" | "Maintenance";

export type UnitAvailabilityUnit = Unit & {
  status?: UnitAvailabilityStatus;
};

export type UnitAvailabilityLease = Pick<Lease, "id" | "unitId" | "tenantId" | "isActive">;

export type UnitAvailabilityTenant = Pick<Tenant, "id" | "firstName" | "lastName">;

export type UnitAvailabilityGridProps = {
  units: UnitAvailabilityUnit[];
  properties: Array<{ id: number; name: string }>;
  leases?: UnitAvailabilityLease[];
  tenants?: UnitAvailabilityTenant[];
  maintenanceUnitIds?: ReadonlySet<number>;
  canEdit?: boolean;
  onEdit?: (unit: UnitAvailabilityUnit) => void;
  onAdd?: () => void;
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  errorMessage?: string;
  emptyDescription?: string;
};

const STATUS_META: Record<
  UnitAvailabilityStatus,
  { variant: NonNullable<BadgeProps["variant"]>; icon: typeof DoorOpen }
> = {
  Occupied: { variant: "success", icon: DoorOpen },
  Vacant: { variant: "secondary", icon: Building2 },
  Maintenance: { variant: "warning", icon: Wrench },
};

function resolveStatus(
  unit: UnitAvailabilityUnit,
  hasActiveLease: boolean,
  maintenanceUnitIds?: ReadonlySet<number>,
): UnitAvailabilityStatus {
  if (unit.status) return unit.status;
  if (unit.isOccupied || hasActiveLease) return "Occupied";
  if (maintenanceUnitIds?.has(unit.id)) return "Maintenance";
  return "Vacant";
}

function tenantName(tenant: UnitAvailabilityTenant): string {
  return `${tenant.firstName} ${tenant.lastName}`.trim();
}

export default function UnitAvailabilityGrid({
  units,
  properties,
  leases = [],
  tenants = [],
  maintenanceUnitIds,
  canEdit = false,
  onEdit,
  onAdd,
  isLoading = false,
  isError = false,
  onRetry,
  errorMessage = "Failed to load units.",
  emptyDescription = "Add a unit to get started.",
}: UnitAvailabilityGridProps) {
  const propertyName = (propertyId: number) =>
    properties.find((property) => property.id === propertyId)?.name ?? `Property #${propertyId}`;

  const groups = useMemo(() => {
    const grouped = new Map<number, UnitAvailabilityUnit[]>();
    for (const unit of units) {
      const existing = grouped.get(unit.propertyId);
      if (existing) existing.push(unit);
      else grouped.set(unit.propertyId, [unit]);
    }
    return Array.from(grouped.entries());
  }, [units]);

  const editable = canEdit && Boolean(onEdit);

  return (
    <section aria-label="Unit availability grid" aria-busy={isLoading || undefined}>
      {isLoading ? (
        <div role="status">
          <span className="sr-only">Loading unit availability.</span>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((item) => (
              <Card key={item} className="p-4">
                <Skeleton className="h-5 w-28" />
                <Skeleton className="mt-3 h-8 w-24" />
                <Skeleton className="mt-3 h-4 w-40" />
              </Card>
            ))}
          </div>
        </div>
      ) : isError ? (
        <div
          role="alert"
          className="panel flex flex-col items-center gap-3 px-5 py-10 text-center text-sm text-danger"
        >
          <span>{errorMessage}</span>
          {onRetry ? (
            <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
              Retry loading
            </Button>
          ) : null}
        </div>
      ) : units.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-card border border-dashed border-line bg-surface px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-ink">No units found</p>
            <p className="text-sm text-muted">{emptyDescription}</p>
          </div>
          {onAdd ? (
            <Button type="button" size="sm" onClick={onAdd}>
              Add your first unit
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map(([propertyId, propertyUnits]) => {
            const name = propertyName(propertyId);
            return (
              <section key={propertyId} aria-label={name} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
                  <h2 className="flex items-center gap-2 font-display text-lg font-medium text-ink">
                    <Building2 className="h-4 w-4 text-brand-dark" aria-hidden="true" />
                    {name}
                  </h2>
                  <Badge variant="secondary">
                    {propertyUnits.length} {propertyUnits.length === 1 ? "unit" : "units"}
                  </Badge>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {propertyUnits.map((unit) => {
                    const activeLease = leases.find(
                      (lease) => lease.unitId === unit.id && lease.isActive,
                    );
                    const status = resolveStatus(unit, Boolean(activeLease), maintenanceUnitIds);
                    const meta = STATUS_META[status];
                    const StatusIcon = meta.icon;
                    const tenant = activeLease
                      ? tenants.find((item) => item.id === activeLease.tenantId)
                      : undefined;
                    const openEditor = () => {
                      if (editable) onEdit?.(unit);
                    };
                    return (
                      <Card
                        key={unit.id}
                        role="article"
                        aria-label={`Unit ${unit.id} - ${unit.unitNumber}, ${status}`}
                        onClick={(event) => {
                          if (!editable) return;
                          if ((event.target as HTMLElement).closest("a,button")) return;
                          openEditor();
                        }}
                        className={cn(
                          "flex h-full flex-col rounded-xl border-line transition-shadow",
                          editable && "cursor-pointer hover:shadow-card",
                        )}
                      >
                        <CardHeader className="flex-row items-start justify-between gap-2 p-4 pb-2">
                          <div className="min-w-0">
                            {editable ? (
                              <button
                                type="button"
                                aria-label={`Edit Unit #${unit.id} - ${unit.unitNumber}`}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  openEditor();
                                }}
                                className="rounded-sm text-left font-medium text-ink focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                              >
                                Unit #{unit.id} - {unit.unitNumber}
                              </button>
                            ) : (
                              <p className="font-medium text-ink">
                                Unit #{unit.id} - {unit.unitNumber}
                              </p>
                            )}
                            <p className="mt-0.5 text-xs text-muted">
                              {unit.bedrooms} bd / {unit.bathrooms} ba / {unit.sizeSqFt} sqft
                            </p>
                          </div>
                          <Badge variant={meta.variant} className="shrink-0">
                            <StatusIcon className="h-3 w-3" aria-hidden="true" />
                            {status}
                          </Badge>
                        </CardHeader>
                        <CardContent className="flex flex-1 flex-col gap-2 p-4 pt-0">
                          <p className="font-display text-2xl font-medium tracking-tight text-ink">
                            {formatCurrency(unit.rent)}
                            <span className="ml-1 text-xs font-normal text-muted">/mo</span>
                          </p>
                          {activeLease ? (
                            <div className="mt-auto space-y-1 border-t border-line pt-2 text-sm">
                              <p className="text-muted">
                                Tenant:{" "}
                                <HubLink
                                  entity="tenant"
                                  id={activeLease.tenantId}
                                  className="rounded-sm font-medium text-brand-dark hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                                >
                                  {tenant ? tenantName(tenant) : `Tenant #${activeLease.tenantId}`}
                                </HubLink>
                              </p>
                              <p className="text-muted">
                                Lease:{" "}
                                <HubLink
                                  entity="lease"
                                  id={activeLease.id}
                                  className="rounded-sm font-medium text-brand-dark hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                                >
                                  Lease #{activeLease.id}
                                </HubLink>
                              </p>
                            </div>
                          ) : (
                            <p className="mt-auto border-t border-line pt-2 text-sm text-muted">
                              {status === "Maintenance"
                                ? "Unavailable while maintenance is open."
                                : "No active tenant."}
                            </p>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}
