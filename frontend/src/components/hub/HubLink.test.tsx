import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import HubLink from "./HubLink";
import { stubApi } from "../../test/apiStub";
import { authState, renderWithProviders } from "../../test/utils";

describe("HubLink", () => {
  it("prefetches property detail on hover", async () => {
    const fetchMock = stubApi({
      "/api/properties/1": { id: 1, name: "Alpha" },
    });
    const { user } = renderWithProviders(
      <HubLink entity="property" id={1}>
        Alpha
      </HubLink>,
      { auth: authState("Admin") },
    );

    const link = screen.getByRole("link", { name: "Alpha" });
    expect(link).toHaveAttribute("href", "/properties/1");

    await user.hover(link);

    await waitFor(() => {
      const urls = fetchMock.mock.calls.map(([input]) =>
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
      );
      expect(urls.some((u) => u.includes("/api/properties/1"))).toBe(true);
    });
  });

  it("prefetches tenant detail on focus", async () => {
    const fetchMock = stubApi({
      "/api/tenants/2": { id: 2, firstName: "Ada", lastName: "Lovelace" },
    });
    renderWithProviders(
      <HubLink entity="tenant" id={2}>
        Ada Lovelace
      </HubLink>,
      { auth: authState("Admin") },
    );

    const link = screen.getByRole("link", { name: "Ada Lovelace" });
    expect(link).toHaveAttribute("href", "/tenants/2");
    link.focus();

    await waitFor(() => {
      const urls = fetchMock.mock.calls.map(([input]) =>
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
      );
      expect(urls.some((u) => u.includes("/api/tenants/2"))).toBe(true);
    });
  });

  it("prefetches lease detail and ledger balance on hover", async () => {
    const fetchMock = stubApi({
      "/api/leases/3": { id: 3, unitId: 1, tenantId: 2 },
      "/api/invoices/lease/3/balance": { leaseId: 3, balanceDue: 0 },
    });
    const { user } = renderWithProviders(
      <HubLink entity="lease" id={3}>
        Lease #3
      </HubLink>,
      { auth: authState("Admin") },
    );

    const link = screen.getByRole("link", { name: "Lease #3" });
    expect(link).toHaveAttribute("href", "/leases/3");

    await user.hover(link);

    await waitFor(() => {
      const urls = fetchMock.mock.calls.map(([input]) =>
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
      );
      expect(urls.some((u) => u.includes("/api/leases/3"))).toBe(true);
      expect(urls.some((u) => u.includes("/api/invoices/lease/3/balance"))).toBe(true);
    });
  });
});
