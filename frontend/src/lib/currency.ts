import { useSyncExternalStore } from "react";

const STORAGE_KEY = "rm_currency";

export const SUPPORTED_CURRENCIES = ["USD", "EUR", "GBP", "INR", "CAD", "AUD"] as const;
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];
export const DEFAULT_CURRENCY: CurrencyCode = "USD";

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

/** The currency currently used by every formatted amount in the app. */
export const getCurrency = (): CurrencyCode => currentCurrency;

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
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Subscribes a component to currency changes so formatted amounts re-render. */
export function useCurrency(): CurrencyCode {
  return useSyncExternalStore(subscribe, getCurrency, () => DEFAULT_CURRENCY);
}

const toAmount = (value: number) => (Number.isFinite(value) ? value : 0);

/** Formats a monetary amount with cents. */
export const formatCurrency = (value: number) => currencyFormatter.format(toAmount(value));

/** Formats a monetary amount without cents, for summary tiles. */
export const formatWholeCurrency = (value: number) =>
  wholeCurrencyFormatter.format(toAmount(value));
