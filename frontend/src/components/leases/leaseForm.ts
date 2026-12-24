import type { LeaseCreate } from "../../services/endpoints/leasesApi";

export type LeaseUnitOption = { id: number; unitNumber: string; propertyId: number };
export type LeaseTenantOption = { id: number; firstName: string; lastName: string };

export function createEmptyLeaseForm(): LeaseCreate {
  const start = new Date();
  const end = new Date(start.getTime() + 365 * 24 * 3600 * 1000);
  return {
    unitId: 0,
    tenantId: 0,
    startDateUtc: start.toISOString().slice(0, 10),
    endDateUtc: end.toISOString().slice(0, 10),
    monthlyRent: 1200,
    securityDeposit: 1200,
  };
}

export function buildLeaseBody(
  form: LeaseCreate,
  units: Array<{ id: number }>,
  tenants: Array<{ id: number }>,
): { body: LeaseCreate } | { error: string } {
  if (!form.startDateUtc || !form.endDateUtc) {
    return { error: "Start and end dates are required." };
  }
  const primaryTenantId = form.tenantId || tenants[0]?.id || 0;
  const coTenants = (form.tenants ?? []).filter(
    (t) => t.role !== 1 && t.tenantId !== primaryTenantId,
  );
  const body: LeaseCreate = {
    ...form,
    startDateUtc: form.startDateUtc.includes("T")
      ? form.startDateUtc
      : `${form.startDateUtc}T00:00:00Z`,
    endDateUtc: form.endDateUtc.includes("T") ? form.endDateUtc : `${form.endDateUtc}T00:00:00Z`,
    unitId: form.unitId || units[0]?.id || 0,
    tenantId: primaryTenantId,
    tenants: primaryTenantId ? [{ tenantId: primaryTenantId, role: 1 }, ...coTenants] : undefined,
  };
  if (!body.unitId || !body.tenantId) {
    return { error: "Create a unit and a tenant before adding a lease." };
  }
  return { body };
}
