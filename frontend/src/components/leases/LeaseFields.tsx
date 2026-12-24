import { useRef, useState } from "react";
import Button from "../ui/Button";
import type { LeaseCreate, LeaseTenantInput } from "../../services/endpoints/leasesApi";
import type { LeaseTenantOption, LeaseUnitOption } from "./leaseForm";

export function LeaseFields({
  form,
  setForm,
  units,
  tenants,
  idPrefix = "lease",
}: {
  form: LeaseCreate;
  setForm: (next: LeaseCreate) => void;
  units: LeaseUnitOption[];
  tenants: LeaseTenantOption[];
  idPrefix?: string;
}) {
  const update = <K extends keyof LeaseCreate>(key: K, value: LeaseCreate[K]) =>
    setForm({ ...form, [key]: value });

  const primaryTenantId = form.tenantId || tenants[0]?.id || 0;
  const coTenants = (form.tenants ?? []).filter(
    (t) => t.role !== 1 && t.tenantId !== primaryTenantId,
  );
  const [coTenantKeys, setCoTenantKeys] = useState<string[]>([]);
  const nextKeyId = useRef(0);
  const allocKey = () => {
    nextKeyId.current += 1;
    return `cotenant-${nextKeyId.current}`;
  };
  const resolvedKeys =
    coTenantKeys.length === coTenants.length
      ? coTenantKeys
      : coTenants.map((_, i) => coTenantKeys[i] ?? `cotenant-init-${i}`);

  const setCoTenants = (next: LeaseTenantInput[], nextKeys?: string[]) => {
    if (nextKeys) setCoTenantKeys(nextKeys);
    setForm({
      ...form,
      tenants: [...(primaryTenantId ? [{ tenantId: primaryTenantId, role: 1 }] : []), ...next],
    });
  };

  const addCoTenant = () => {
    const taken = new Set([primaryTenantId, ...coTenants.map((c) => c.tenantId)]);
    const candidate = tenants.find((t) => !taken.has(t.id));
    if (!candidate) return;
    setCoTenants(
      [...coTenants, { tenantId: candidate.id, role: 2 }],
      [...resolvedKeys, allocKey()],
    );
  };

  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-3 rounded-md border border-line bg-surface-muted p-3 text-sm">
        <div className="field">
          <label htmlFor={`${idPrefix}-unit-select`} className="mb-1 font-medium">
            Unit
          </label>
          <select
            id={`${idPrefix}-unit-select`}
            className="w-full field-input"
            value={form.unitId || units[0]?.id || 0}
            onChange={(e) => update("unitId", Number(e.target.value))}
          >
            {units.map((unit) => (
              <option key={unit.id} value={unit.id}>
                Unit #{unit.id} — {unit.unitNumber} (Property #{unit.propertyId})
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${idPrefix}-tenant-select`} className="mb-1 font-medium">
            Primary Tenant
          </label>
          <select
            id={`${idPrefix}-tenant-select`}
            className="w-full field-input"
            value={primaryTenantId}
            onChange={(e) => {
              const nextPrimary = Number(e.target.value);
              const kept = coTenants
                .map((c, i) => ({ c, key: resolvedKeys[i] }))
                .filter((entry) => entry.c.tenantId !== nextPrimary);
              setCoTenantKeys(kept.map((entry) => entry.key));
              setForm({
                ...form,
                tenantId: nextPrimary,
                tenants: [{ tenantId: nextPrimary, role: 1 }, ...kept.map((entry) => entry.c)],
              });
            }}
          >
            {tenants.map((tenant) => (
              <option key={tenant.id} value={tenant.id}>
                Tenant #{tenant.id} — {tenant.firstName} {tenant.lastName}
              </option>
            ))}
          </select>
        </div>
        <div className="col-span-2 space-y-2 border-t border-line pt-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted">Co-signers &amp; Occupants</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={addCoTenant}
              disabled={tenants.length <= 1 + coTenants.length}
            >
              Add co-tenant
            </Button>
          </div>
          {coTenants.map((co, idx) => (
            <div key={resolvedKeys[idx]} className="flex items-center gap-2">
              <select
                aria-label={`Co-tenant ${idx + 1}`}
                className="field-input flex-1"
                value={co.tenantId}
                onChange={(e) => {
                  const next = [...coTenants];
                  next[idx] = { ...co, tenantId: Number(e.target.value) };
                  setCoTenants(next, resolvedKeys);
                }}
              >
                {tenants
                  .filter(
                    (t) =>
                      t.id !== primaryTenantId &&
                      !coTenants.some(
                        (other, otherIdx) => otherIdx !== idx && other.tenantId === t.id,
                      ),
                  )
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      Tenant #{t.id} — {t.firstName} {t.lastName}
                    </option>
                  ))}
              </select>
              <select
                aria-label={`Co-tenant ${idx + 1} role`}
                className="field-input w-32"
                value={co.role}
                onChange={(e) => {
                  const next = [...coTenants];
                  next[idx] = { ...co, role: Number(e.target.value) };
                  setCoTenants(next, resolvedKeys);
                }}
              >
                <option value={2}>Co-signer</option>
                <option value={3}>Occupant</option>
              </select>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-danger"
                onClick={() =>
                  setCoTenants(
                    coTenants.filter((_, i) => i !== idx),
                    resolvedKeys.filter((_, i) => i !== idx),
                  )
                }
              >
                Remove
              </Button>
            </div>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="field">
          <label htmlFor={`${idPrefix}-start`} className="field-label">
            Start Date
          </label>
          <input
            id={`${idPrefix}-start`}
            className="field-input"
            type="date"
            value={form.startDateUtc}
            onChange={(e) => update("startDateUtc", e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor={`${idPrefix}-end`} className="field-label">
            End Date
          </label>
          <input
            id={`${idPrefix}-end`}
            className="field-input"
            type="date"
            value={form.endDateUtc}
            onChange={(e) => update("endDateUtc", e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor={`${idPrefix}-rent`} className="field-label">
            Monthly Rent (USD)
          </label>
          <input
            id={`${idPrefix}-rent`}
            className="field-input"
            type="number"
            min={0}
            step="0.01"
            value={form.monthlyRent}
            onChange={(e) => update("monthlyRent", Number(e.target.value))}
          />
        </div>
        <div className="field">
          <label htmlFor={`${idPrefix}-deposit`} className="field-label">
            Security Deposit (USD)
          </label>
          <input
            id={`${idPrefix}-deposit`}
            className="field-input"
            type="number"
            min={0}
            step="0.01"
            value={form.securityDeposit}
            onChange={(e) => update("securityDeposit", Number(e.target.value))}
          />
        </div>
      </div>
    </>
  );
}
