import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import Router from "./Router";
import {
  DEFAULT_CURRENCY,
  getExchangeRate,
  resetExchangeRates,
  setCurrency,
} from "../lib/currency";
import { paged, stubApi } from "../test/apiStub";
import { authState, renderWithProviders } from "../test/utils";

describe("Router", () => {
  beforeEach(() => {
    localStorage.clear();
    resetExchangeRates();
    setCurrency(DEFAULT_CURRENCY);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("re-renders the active routed page when display currency changes without a reload", async () => {
    stubApi({
      "/api/currency/rates": {
        base: "USD",
        asOfDate: "2026-12-24",
        fetchedAtUtc: "2026-12-24T12:00:00Z",
        source: "ECB (Frankfurter)",
        isLive: true,
        isStale: false,
        rates: { USD: 1, EUR: 0.9 },
      },
      "/api/properties/1": {
        id: 1,
        name: "Alpha Property",
        addressLine1: "1 Main Street",
        city: "Springfield",
        state: "IL",
        zip: "62701",
        country: "USA",
        createdAt: "2026-01-01T00:00:00Z",
      },
      "/api/units": paged([
        {
          id: 1,
          propertyId: 1,
          unitNumber: "2A",
          bedrooms: 2,
          bathrooms: 1,
          rent: 1000,
          sizeSqFt: 800,
          isOccupied: true,
        },
      ]),
      "/api/leases": paged([
        {
          id: 1,
          unitId: 1,
          tenantId: 1,
          tenantName: "Ada Lovelace",
          startDateUtc: "2026-01-01T00:00:00Z",
          endDateUtc: "2026-12-31T00:00:00Z",
          monthlyRent: 1000,
          securityDeposit: 500,
          isActive: true,
          storedIsActive: true,
          createdAtUtc: "2026-01-01T00:00:00Z",
        },
      ]),
    });

    const { user } = renderWithProviders(<Router />, {
      auth: authState("Admin"),
      route: "/properties/1",
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Alpha Property" }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("$1,000.00").length).toBeGreaterThan(0);
    await waitFor(() => expect(getExchangeRate("EUR")).toBe(0.9));

    await user.click(screen.getByRole("combobox", { name: "Display currency" }));
    await user.click(await screen.findByRole("option", { name: "EUR" }));

    await waitFor(() => {
      expect(screen.getAllByText("€900.00").length).toBeGreaterThan(0);
    });
    expect(screen.queryByText("$1,000.00")).not.toBeInTheDocument();
  });
});
