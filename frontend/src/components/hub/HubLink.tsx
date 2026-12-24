import type { FocusEvent, MouseEvent } from "react";
import { Link, type LinkProps } from "react-router-dom";
import { hubHref } from "../../lib/entityCodes";
import { invoicesApi } from "../../services/endpoints/invoicesApi";
import { leasesApi } from "../../services/endpoints/leasesApi";
import { propertiesApi } from "../../services/endpoints/propertiesApi";
import { tenantsApi } from "../../services/endpoints/tenantsApi";

type HubEntity = "property" | "tenant" | "lease";

type HubLinkProps = Omit<LinkProps, "to" | "id"> & {
  entity: HubEntity;
  id: number;
};

const PREFETCH_OPTIONS = { ifOlderThan: 30 };

/**
 * Link to an entity's 360° hub that warms the RTK Query cache on hover/focus
 * so the destination page renders with data already in flight.
 */
export default function HubLink({
  entity,
  id,
  onMouseEnter,
  onFocus,
  children,
  ...rest
}: HubLinkProps) {
  const prefetchProperty = propertiesApi.usePrefetch("getProperty", PREFETCH_OPTIONS);
  const prefetchTenant = tenantsApi.usePrefetch("getTenant", PREFETCH_OPTIONS);
  const prefetchLease = leasesApi.usePrefetch("getLease", PREFETCH_OPTIONS);
  const prefetchBalance = invoicesApi.usePrefetch("getLeaseLedgerBalance", PREFETCH_OPTIONS);

  const warm = () => {
    if (entity === "property") void prefetchProperty(id);
    else if (entity === "tenant") void prefetchTenant(id);
    else {
      void prefetchLease(id);
      void prefetchBalance(id);
    }
  };

  const to =
    entity === "property"
      ? hubHref("Property", id)
      : entity === "tenant"
        ? hubHref("Tenant", id)
        : hubHref("Lease", id);

  return (
    <Link
      {...rest}
      to={to}
      onMouseEnter={(event: MouseEvent<HTMLAnchorElement>) => {
        warm();
        onMouseEnter?.(event);
      }}
      onFocus={(event: FocusEvent<HTMLAnchorElement>) => {
        warm();
        onFocus?.(event);
      }}
    >
      {children}
    </Link>
  );
}
