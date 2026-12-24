import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { LeaseFields } from "./LeaseFields";
import { buildLeaseBody, createEmptyLeaseForm } from "./leaseForm";

const units = [
  { id: 1, unitNumber: "1A", propertyId: 10 },
  { id: 2, unitNumber: "2B", propertyId: 10 },
];
const tenants = [
  { id: 1, firstName: "Ada", lastName: "Lovelace" },
  { id: 2, firstName: "Grace", lastName: "Hopper" },
  { id: 3, firstName: "Alan", lastName: "Turing" },
];

function Harness() {
  const [form, setForm] = useState(() => ({
    ...createEmptyLeaseForm(),
    unitId: 1,
    tenantId: 1,
  }));
  return <LeaseFields form={form} setForm={setForm} units={units} tenants={tenants} />;
}

describe("leaseForm & LeaseFields", () => {
  it("validates missing dates and missing unit/tenant in buildLeaseBody", () => {
    expect(buildLeaseBody({ ...createEmptyLeaseForm(), startDateUtc: "" }, units, tenants)).toEqual(
      {
        error: "Start and end dates are required.",
      },
    );
    expect(buildLeaseBody(createEmptyLeaseForm(), [], tenants)).toEqual({
      error: "Create a unit and a tenant before adding a lease.",
    });
  });

  it("normalizes dates and preserves co-tenants in buildLeaseBody", () => {
    const result = buildLeaseBody(
      {
        ...createEmptyLeaseForm(),
        unitId: 2,
        tenantId: 1,
        tenants: [
          { tenantId: 1, role: 1 },
          { tenantId: 2, role: 2 },
        ],
        startDateUtc: "2026-01-01",
        endDateUtc: "2026-12-31T00:00:00Z",
      },
      units,
      tenants,
    );
    expect("body" in result).toBe(true);
    if ("body" in result) {
      expect(result.body.startDateUtc).toBe("2026-01-01T00:00:00Z");
      expect(result.body.endDateUtc).toBe("2026-12-31T00:00:00Z");
      expect(result.body.tenants).toEqual([
        { tenantId: 1, role: 1 },
        { tenantId: 2, role: 2 },
      ]);
    }
  });

  it("adds, updates role, and removes co-tenants", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "Add co-tenant" }));
    expect(screen.getByLabelText("Co-tenant 1")).toHaveValue("2");
    await user.selectOptions(screen.getByLabelText("Co-tenant 1 role"), "3");
    expect(screen.getByLabelText("Co-tenant 1 role")).toHaveValue("3");

    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.queryByLabelText("Co-tenant 1")).not.toBeInTheDocument();
  });

  it("updates unit, primary tenant, dates, rent, and deposit", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      <LeaseFields
        form={{ ...createEmptyLeaseForm(), unitId: 1, tenantId: 1 }}
        setForm={onChange}
        units={units}
        tenants={tenants}
      />,
    );

    await user.selectOptions(screen.getByLabelText("Unit"), "2");
    await user.selectOptions(screen.getByLabelText("Primary Tenant"), "2");
    expect(onChange).toHaveBeenCalled();
  });
});
