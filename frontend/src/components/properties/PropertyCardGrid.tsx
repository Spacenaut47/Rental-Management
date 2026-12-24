import HubLink from "../hub/HubLink";
import { Building2, MapPin } from "lucide-react";
import type { Property } from "../../types/property";
import type { Unit } from "../../services/endpoints/unitsApi";
import RoleGate from "../../features/auth/RoleGate";
import { formatCurrency } from "../../lib/currency";
import Button from "../ui/Button";
import { Badge } from "../ui/badge";
import { Card } from "../ui/card";
import { Checkbox } from "../ui/checkbox";
import { Skeleton } from "../ui/skeleton";

type PropertyCardGridProps = {
  properties: Property[];
  units: Unit[];
  canManage: boolean;
  canDelete: boolean;
  selected?: ReadonlySet<number>;
  onToggleSelect?: (id: number) => void;
  onEdit: (property: Property) => void;
  onDelete: (property: Property) => void;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  unitsLoading?: boolean;
  unitsError?: boolean;
  onRetryUnits?: () => void;
  emptyTitle: string;
  emptyDescription: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
};

export default function PropertyCardGrid({
  properties,
  units,
  canManage,
  canDelete,
  selected,
  onToggleSelect,
  onEdit,
  onDelete,
  isLoading,
  isError,
  onRetry,
  unitsLoading = false,
  unitsError = false,
  onRetryUnits,
  emptyTitle,
  emptyDescription,
  emptyActionLabel,
  onEmptyAction,
}: PropertyCardGridProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <Card key={index} className="space-y-3 p-4">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-2 w-full" />
            <Skeleton className="h-4 w-1/3" />
          </Card>
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <Card className="flex flex-col items-center justify-center gap-3 p-8 text-center">
        <p className="text-sm font-medium text-danger">Failed to load properties.</p>
        <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
          Retry
        </Button>
      </Card>
    );
  }

  if (properties.length === 0) {
    return (
      <Card className="flex flex-col items-center justify-center gap-2 p-8 text-center">
        <Building2 className="h-8 w-8 text-muted" aria-hidden="true" />
        <h3 className="text-base font-semibold text-ink">{emptyTitle}</h3>
        <p className="text-sm text-muted">{emptyDescription}</p>
        {emptyActionLabel && onEmptyAction ? (
          <Button type="button" size="sm" className="mt-2" onClick={onEmptyAction}>
            {emptyActionLabel}
          </Button>
        ) : null}
      </Card>
    );
  }

  return (
    <section
      aria-label="Properties architectural grid"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      {properties.map((property) => {
        const propertyUnits = units.filter((unit) => unit.propertyId === property.id);
        const totalUnits = propertyUnits.length;
        const occupiedUnits = propertyUnits.filter((unit) => unit.isOccupied).length;
        const occupancyPct = totalUnits > 0 ? Math.round((occupiedUnits / totalUnits) * 100) : 0;
        const monthlyRentRollup = propertyUnits
          .filter((unit) => unit.isOccupied)
          .reduce((sum, unit) => sum + unit.rent, 0);

        return (
          <Card
            key={property.id}
            className="flex flex-col justify-between gap-4 p-4 transition-colors hover:border-brand/40"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="font-mono text-[11px]">
                      {property.code ?? `Property #${property.id}`}
                    </Badge>
                  </div>
                  <HubLink
                    entity="property"
                    id={property.id}
                    className="mt-1.5 block truncate rounded-sm text-base font-semibold text-brand hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                  >
                    {property.name}
                  </HubLink>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                    <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {property.city}, {property.state}
                    </span>
                  </p>
                </div>
                {canDelete && onToggleSelect ? (
                  <Checkbox
                    checked={selected?.has(property.id) ?? false}
                    onCheckedChange={() => onToggleSelect(property.id)}
                    aria-label={`Select property ${property.name}`}
                  />
                ) : null}
              </div>

              {unitsLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : unitsError ? (
                <div className="flex items-center justify-between rounded-md bg-danger-soft px-3 py-2 text-xs text-danger-dark">
                  <span>Unit metrics unavailable</span>
                  {onRetryUnits ? (
                    <Button type="button" variant="ghost" size="sm" onClick={onRetryUnits}>
                      Retry
                    </Button>
                  ) : null}
                </div>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted">Occupancy</span>
                      <span className="font-medium text-ink">
                        {occupiedUnits} / {totalUnits} units ({occupancyPct}%)
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={`${property.name} occupancy`}
                      aria-valuenow={occupancyPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-2 w-full overflow-hidden rounded-full bg-surface-muted"
                    >
                      <div
                        className="h-full rounded-full bg-brand transition-all"
                        style={{ width: `${occupancyPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-md bg-surface-muted px-3 py-2 text-xs">
                    <span className="text-muted">Monthly rent roll-up</span>
                    <span className="font-semibold text-ink">
                      {formatCurrency(monthlyRentRollup)}
                    </span>
                  </div>
                </>
              )}
            </div>

            {canManage ? (
              <div className="flex items-center justify-end gap-1 border-t border-line pt-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Edit property ${property.name}`}
                  onClick={() => onEdit(property)}
                >
                  Edit
                </Button>
                <RoleGate allow={["Admin"]}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete property ${property.name}`}
                    className="text-danger hover:bg-danger-soft"
                    onClick={() => onDelete(property)}
                  >
                    Delete
                  </Button>
                </RoleGate>
              </div>
            ) : null}
          </Card>
        );
      })}
    </section>
  );
}
