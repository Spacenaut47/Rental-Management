import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_CURRENCY,
  convertFromUsd,
  formatAxisCurrency,
  formatCurrency,
  formatCurrencyIn,
  formatWholeCurrency,
  getCurrency,
  getExchangeRate,
  getExchangeRatesMeta,
  resetExchangeRates,
  setCurrency,
  setExchangeRates,
  useCurrency,
} from "./currency";

describe("currency", () => {
  beforeEach(() => {
    localStorage.clear();
    resetExchangeRates();
    setCurrency(DEFAULT_CURRENCY);
  });

  it("formats USD by default", () => {
    expect(getCurrency()).toBe("USD");
    expect(formatCurrency(1234.5)).toBe("$1,234.50");
    expect(formatWholeCurrency(1234.5)).toBe("$1,235");
  });

  it("falls back to USD when no live rate is loaded for the selected currency", () => {
    setCurrency("EUR");
    expect(getCurrency()).toBe("EUR");
    expect(getExchangeRate("EUR")).toBeUndefined();
    expect(formatCurrency(100)).toBe("$100.00");
    expect(formatWholeCurrency(100)).toBe("$100");
    expect(formatCurrencyIn("EUR", 100)).toBe("$100.00");
    expect(formatAxisCurrency(500, "EUR")).toBe("$500");
  });

  it("converts values using live exchange rates and persists the choice", () => {
    setExchangeRates(
      { EUR: 0.935, INR: 92.89 },
      { asOfDate: "2026-12-24", source: "ECB (Frankfurter)", isLive: true },
    );
    setCurrency("EUR");

    expect(getCurrency()).toBe("EUR");
    expect(getExchangeRatesMeta()).toMatchObject({
      asOfDate: "2026-12-24",
      source: "ECB (Frankfurter)",
      isLive: true,
      isStale: false,
    });
    expect(convertFromUsd(10)).toBeCloseTo(9.35, 4);
    expect(formatCurrency(10)).toBe("€9.35");
    expect(formatWholeCurrency(100)).toBe("€94");
    expect(localStorage.getItem("rm_currency")).toBe("EUR");

    setCurrency("INR");
    expect(formatCurrency(100)).toBe("₹9,289.00");
  });

  it("formats an explicit currency with live conversion without changing the active one", () => {
    setExchangeRates({ EUR: 0.92 }, { isLive: true });
    expect(formatCurrencyIn("EUR", 1000)).toBe("€920.00");
    expect(formatAxisCurrency(1_200_000, "EUR")).toBe("€1.1M");
    expect(formatCurrencyIn("USD", Number.NaN)).toBe("$0.00");
    expect(getCurrency()).toBe("USD");
  });

  it("ignores unsupported currencies and invalid rates", () => {
    setExchangeRates({ EUR: -1, GBP: Number.NaN, XYZ: 2 });
    expect(getExchangeRate("EUR")).toBeUndefined();
    expect(getExchangeRate("GBP")).toBeUndefined();
    expect(getExchangeRate("USD")).toBe(1);

    setCurrency("EUR");
    // @ts-expect-error - runtime guard for untrusted storage/select values
    setCurrency("XYZ");
    expect(getCurrency()).toBe("EUR");
  });

  it("falls back to zero for non-finite values", () => {
    expect(formatCurrency(Number.NaN)).toBe("$0.00");
    expect(formatWholeCurrency(Number.POSITIVE_INFINITY)).toBe("$0");
  });

  it("does not re-render useCurrency() on setExchangeRates() while on USD, but does on EUR", () => {
    let renderCount = 0;
    const { result } = renderHook(() => {
      renderCount += 1;
      return useCurrency();
    });

    expect(result.current).toBe("USD");
    expect(renderCount).toBe(1);

    act(() => {
      setExchangeRates({ EUR: 0.92 }, { isLive: true });
    });
    expect(renderCount).toBe(1);

    act(() => {
      setCurrency("EUR");
    });
    expect(result.current).toBe("EUR");
    expect(renderCount).toBe(2);

    act(() => {
      setExchangeRates({ EUR: 0.95 }, { isLive: true });
    });
    expect(renderCount).toBe(3);
  });
});
