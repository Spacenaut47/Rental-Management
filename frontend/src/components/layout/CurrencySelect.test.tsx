import { beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import CurrencySelect from "./CurrencySelect";
import {
  DEFAULT_CURRENCY,
  formatCurrency,
  getCurrency,
  getExchangeRate,
  resetExchangeRates,
  setCurrency,
} from "../../lib/currency";
import { stubApi } from "../../test/apiStub";
import { authState, renderWithProviders } from "../../test/utils";

describe("CurrencySelect", () => {
  beforeEach(() => {
    localStorage.clear();
    resetExchangeRates();
    setCurrency(DEFAULT_CURRENCY);
  });

  it("loads live exchange rates from /api/currency/rates, enables options, and converts amounts", async () => {
    stubApi({
      "/api/currency/rates": {
        base: "USD",
        asOfDate: "2026-12-24",
        fetchedAtUtc: "2026-12-24T12:00:00Z",
        source: "ECB (Frankfurter)",
        isLive: true,
        isStale: false,
        rates: { USD: 1, EUR: 0.935, INR: 92.89 },
      },
    });

    const { user } = renderWithProviders(<CurrencySelect />, { auth: authState("Admin") });

    await waitFor(() => expect(getExchangeRate("EUR")).toBe(0.935));
    expect(getExchangeRate("INR")).toBe(92.89);

    await user.click(screen.getByRole("combobox"));
    const eurOption = await screen.findByRole("option", { name: "EUR" });
    expect(eurOption).not.toHaveAttribute("aria-disabled", "true");

    await user.click(eurOption);
    expect(getCurrency()).toBe("EUR");
    expect(formatCurrency(100)).toBe("€93.50");
  });

  it("keeps non-USD options disabled when live exchange rates are unavailable", async () => {
    stubApi({
      "/api/currency/rates": {
        base: "USD",
        asOfDate: null,
        fetchedAtUtc: "2026-12-24T12:00:00Z",
        source: "unavailable",
        isLive: false,
        isStale: false,
        rates: { USD: 1 },
      },
    });

    const { user } = renderWithProviders(<CurrencySelect />, { auth: authState("Admin") });

    await user.click(screen.getByRole("combobox"));
    const eurOption = await screen.findByRole("option", { name: "EUR" });
    expect(eurOption).toHaveAttribute("aria-disabled", "true");
  });

  it("ignores malformed /api/currency/rates payloads without a rates object", async () => {
    stubApi({
      "/api/currency/rates": {
        properties: 0,
      },
    });

    const { user } = renderWithProviders(<CurrencySelect />, { auth: authState("Admin") });

    await user.click(screen.getByRole("combobox"));
    const eurOption = await screen.findByRole("option", { name: "EUR" });
    expect(eurOption).toHaveAttribute("aria-disabled", "true");
  });
});
