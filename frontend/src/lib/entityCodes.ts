export type EntityType = "Property" | "Unit" | "Tenant" | "Lease" | "Payment";

const prefixes: Record<EntityType, string> = {
  Property: "PROP",
  Unit: "UNT",
  Tenant: "TEN",
  Lease: "LSE",
  Payment: "PAY",
};

const prefixToType: Record<string, EntityType> = {
  PROP: "Property",
  UNT: "Unit",
  TEN: "Tenant",
  LSE: "Lease",
  PAY: "Payment",
};

/** Mirrors backend `EntityCodes`: prefix plus the id padded to 3 digits. */
export function entityCode(entityType: EntityType, id: number): string {
  return `${prefixes[entityType]}-${String(id).padStart(3, "0")}`;
}

/** Parses a typed code such as `LSE-2041`, `prop-12` or `LSE012`. */
export function parseEntityCode(term: string): { entityType: EntityType; id: number } | null {
  const match = /^(PROP|UNT|TEN|LSE|PAY)-?0*(\d+)$/i.exec(term.trim());
  if (!match) return null;
  const id = Number(match[2]);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return { entityType: prefixToType[match[1].toUpperCase()], id };
}

/** Route for an entity's 360° hub (or its editor when no hub exists yet). */
export function hubHref(entityType: EntityType, id: number): string {
  switch (entityType) {
    case "Property":
      return `/properties/${id}`;
    case "Tenant":
      return `/tenants/${id}`;
    case "Lease":
      return `/leases/${id}`;
    case "Unit":
      return `/units?edit=${id}`;
    case "Payment":
      return `/payments?edit=${id}`;
  }
}
