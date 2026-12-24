import { useEffect } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import {
  SUPPORTED_CURRENCIES,
  getExchangeRate,
  setCurrency,
  setExchangeRates,
  useCurrency,
  useExchangeRatesVersion,
  type CurrencyCode,
} from "../../lib/currency";
import { useGetExchangeRatesQuery } from "../../services/endpoints/currencyApi";

/**
 * Display-currency picker backed by live ECB exchange rates from `/api/currency/rates`.
 * Non-USD options stay disabled until a live rate is available so amounts never show
 * a mismatched currency symbol without real conversion.
 */
export default function CurrencySelect() {
  const currency = useCurrency();
  useExchangeRatesVersion();
  const { data } = useGetExchangeRatesQuery();

  useEffect(() => {
    if (!data?.rates || typeof data.rates !== "object") return;
    setExchangeRates(data.rates, {
      asOfDate: data.asOfDate,
      source: data.source,
      isLive: data.isLive,
      isStale: data.isStale,
    });
  }, [data]);

  const rateFor = (code: CurrencyCode): number | undefined =>
    code === "USD" ? 1 : (data?.rates?.[code] ?? getExchangeRate(code));
  const activeRate = rateFor(currency);
  let title = "Display currency (USD)";
  if (currency !== "USD") {
    if (activeRate !== undefined) {
      const dateNote = data?.asOfDate ? ` · ${data.source} ${data.asOfDate}` : "";
      title = `Display currency (1 USD = ${activeRate} ${currency}${dateNote})`;
    } else {
      title = "Live exchange rates unavailable — displaying USD";
    }
  }

  return (
    <>
      <span id="currency-select-label" className="sr-only">
        Display currency
      </span>
      <Select value={currency} onValueChange={(value) => setCurrency(value as CurrencyCode)}>
        <SelectTrigger
          aria-labelledby="currency-select-label"
          className="h-8 w-[5.5rem] text-xs"
          title={title}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {SUPPORTED_CURRENCIES.map((code) => (
            <SelectItem key={code} value={code} disabled={rateFor(code) === undefined}>
              {code}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
