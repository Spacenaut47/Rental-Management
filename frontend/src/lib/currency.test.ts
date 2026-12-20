import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_CURRENCY,
  formatCurrency,
  formatCurrencyIn,
  formatWholeCurrency,
  getCurrency,
  setCurrency,
} from "./currency";

describe("currency", () => {
  beforeEach(() => {
    localStorage.clear();
    setCurrency(DEFAULT_CURRENCY);
  });

  it("formats USD by default", () => {
    expect(getCurrency()).toBe("USD");
    expect(formatCurrency(1234.5)).toBe("$1,234.50");
    expect(formatWholeCurrency(1234.5)).toBe("$1,235");
  });

  it("switches formatting and persists the choice", () => {
    setCurrency("EUR");

    expect(getCurrency()).toBe("EUR");
    expect(formatCurrency(10)).toBe("€10.00");
    expect(localStorage.getItem("rm_currency")).toBe("EUR");
  });

  it("formats an explicit currency without changing the active one", () => {
    expect(formatCurrencyIn("EUR", 1234.5)).toBe("€1,234.50");
    expect(formatCurrencyIn("USD", Number.NaN)).toBe("$0.00");
    expect(getCurrency()).toBe("USD");
  });

  it("ignores unsupported currencies", () => {
    setCurrency("EUR");
    // @ts-expect-error - runtime guard for untrusted storage/select values
    setCurrency("XYZ");
    expect(getCurrency()).toBe("EUR");
  });

  it("falls back to zero for non-finite values", () => {
    expect(formatCurrency(Number.NaN)).toBe("$0.00");
    expect(formatWholeCurrency(Number.POSITIVE_INFINITY)).toBe("$0");
  });
});
