import { useSyncExternalStore } from "react";

const STORAGE_KEY = "rm_currency";

export const SUPPORTED_CURRENCIES = ["USD", "EUR", "GBP", "INR", "CAD", "AUD"] as const;
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];
export const DEFAULT_CURRENCY: CurrencyCode = "USD";

export type ExchangeRatesMeta = {
  asOfDate: string | null;
  source: string;
  isLive: boolean;
  isStale: boolean;
};

const defaultMeta: ExchangeRatesMeta = {
  asOfDate: null,
  source: "",
  isLive: false,
  isStale: false,
};

let liveRates: Partial<Record<CurrencyCode, number>> = { USD: 1 };
let ratesMeta: ExchangeRatesMeta = { ...defaultMeta };
let ratesVersion = 0;

function isCurrency(value: unknown): value is CurrencyCode {
  return typeof value === "string" && (SUPPORTED_CURRENCIES as readonly string[]).includes(value);
}

function readStoredCurrency(): CurrencyCode {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isCurrency(stored) ? stored : DEFAULT_CURRENCY;
  } catch {
    return DEFAULT_CURRENCY;
  }
}

let currentCurrency: CurrencyCode = readStoredCurrency();
const listeners = new Set<() => void>();

const buildFormatter = (currency: CurrencyCode, whole: boolean) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    ...(whole ? { maximumFractionDigits: 0 } : {}),
  });

let currencyFormatter = buildFormatter(currentCurrency, false);
let wholeCurrencyFormatter = buildFormatter(currentCurrency, true);
const usdFormatter = buildFormatter("USD", false);
const usdWholeFormatter = buildFormatter("USD", true);

function notify() {
  listeners.forEach((listener) => listener());
}

/** The currency currently selected in the UI. */
export const getCurrency = (): CurrencyCode => currentCurrency;

/** Returns the live exchange rate relative to 1 USD, if loaded. */
export const getExchangeRate = (currency: CurrencyCode): number | undefined => liveRates[currency];

/** Returns metadata about the currently loaded exchange rates. */
export const getExchangeRatesMeta = (): ExchangeRatesMeta => ratesMeta;

/** Updates the live exchange rates (base USD = 1) and notifies subscribers. */
export const setExchangeRates = (
  rates: Record<string, number>,
  meta?: Partial<ExchangeRatesMeta>,
): void => {
  const safeRates = rates && typeof rates === "object" ? rates : {};
  const next: Partial<Record<CurrencyCode, number>> = { USD: 1 };
  for (const code of SUPPORTED_CURRENCIES) {
    if (code === "USD") continue;
    const rate = safeRates[code];
    if (typeof rate === "number" && Number.isFinite(rate) && rate > 0) {
      next[code] = rate;
    }
  }
  liveRates = next;
  ratesMeta = {
    asOfDate: meta?.asOfDate ?? null,
    source: meta?.source ?? "",
    isLive: Boolean(meta?.isLive),
    isStale: Boolean(meta?.isStale),
  };
  ratesVersion += 1;
  notify();
};

/** Clears live exchange rates back to USD-only (for tests). */
export const resetExchangeRates = (): void => {
  liveRates = { USD: 1 };
  ratesMeta = { ...defaultMeta };
  ratesVersion += 1;
  notify();
};

/** Changes the active currency, persists it, and notifies subscribers. */
export const setCurrency = (currency: CurrencyCode): void => {
  if (!isCurrency(currency) || currency === currentCurrency) return;
  currentCurrency = currency;
  currencyFormatter = buildFormatter(currency, false);
  wholeCurrencyFormatter = buildFormatter(currency, true);
  try {
    window.localStorage.setItem(STORAGE_KEY, currency);
  } catch {
    // Storage may be unavailable in private browsing or tests.
  }
  notify();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Subscribes to live exchange-rate updates without coupling to the selected currency. */
export function useExchangeRatesVersion(): number {
  return useSyncExternalStore(
    subscribe,
    () => ratesVersion,
    () => 0,
  );
}

/** Subscribes a component to currency or live-rate changes so formatted amounts re-render. */
export function useCurrency(): CurrencyCode {
  useSyncExternalStore(
    subscribe,
    () => (currentCurrency === "USD" ? "USD" : `${currentCurrency}:${ratesVersion}`),
    () => DEFAULT_CURRENCY,
  );
  return currentCurrency;
}

const toAmount = (value: number) => (Number.isFinite(value) ? value : 0);

/** Converts a USD amount using the live rate for `currency`, or undefined if unavailable. */
export const convertFromUsd = (value: number, currency: CurrencyCode = currentCurrency): number => {
  const rate = liveRates[currency];
  return toAmount(value) * (rate ?? 1);
};

function effectiveCurrency(currency: CurrencyCode): CurrencyCode {
  return liveRates[currency] !== undefined ? currency : "USD";
}

/** Formats a monetary amount with cents in an explicit currency (falls back to USD if rate unavailable). */
export const formatCurrencyIn = (currency: CurrencyCode, value: number) => {
  const target = effectiveCurrency(currency);
  return buildFormatter(target, false).format(convertFromUsd(value, target));
};

function currencySymbol(currency: CurrencyCode): string {
  const parts = new Intl.NumberFormat("en-US", { style: "currency", currency }).formatToParts(0);
  return parts.find((part) => part.type === "currency")?.value ?? currency;
}

/** Formats an axis tick compactly in the selected currency (e.g. `$1.2M`, `€5k`). */
export function formatAxisCurrency(value: number, currency: CurrencyCode): string {
  const target = effectiveCurrency(currency);
  const symbol = currencySymbol(target);
  const converted = convertFromUsd(value, target);
  if (Math.abs(converted) >= 1_000_000) return `${symbol}${(converted / 1_000_000).toFixed(1)}M`;
  if (Math.abs(converted) >= 1_000) return `${symbol}${Math.round(converted / 1_000)}k`;
  return `${symbol}${Math.round(converted)}`;
}

/** Formats a monetary amount with cents (falls back to USD if live rate is not loaded). */
export const formatCurrency = (value: number) => {
  if (liveRates[currentCurrency] === undefined) {
    return usdFormatter.format(toAmount(value));
  }
  return currencyFormatter.format(convertFromUsd(value, currentCurrency));
};

/** Formats a monetary amount without cents, for summary tiles. */
export const formatWholeCurrency = (value: number) => {
  if (liveRates[currentCurrency] === undefined) {
    return usdWholeFormatter.format(toAmount(value));
  }
  return wholeCurrencyFormatter.format(convertFromUsd(value, currentCurrency));
};
