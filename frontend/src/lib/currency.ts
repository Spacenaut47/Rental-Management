const currency = "USD";

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency,
});

const wholeCurrencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency,
  maximumFractionDigits: 0,
});

const toAmount = (value: number) => (Number.isFinite(value) ? value : 0);

/** Formats a monetary amount with cents. */
export const formatCurrency = (value: number) => currencyFormatter.format(toAmount(value));

/** Formats a monetary amount without cents, for summary tiles. */
export const formatWholeCurrency = (value: number) =>
  wholeCurrencyFormatter.format(toAmount(value));
