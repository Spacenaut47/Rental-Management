import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import {
  SUPPORTED_CURRENCIES,
  setCurrency,
  useCurrency,
  type CurrencyCode,
} from "../../lib/currency";

/**
 * Compact display-currency picker. The choice is persisted locally and every
 * formatted amount re-renders through the currency subscription.
 */
export default function CurrencySelect() {
  const currency = useCurrency();
  return (
    <>
      <span id="currency-select-label" className="sr-only">
        Display currency
      </span>
      <Select value={currency} onValueChange={(value) => setCurrency(value as CurrencyCode)}>
        <SelectTrigger
          aria-labelledby="currency-select-label"
          className="h-8 w-[5.5rem] text-xs"
          title="Display currency"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {SUPPORTED_CURRENCIES.map((code) => (
            <SelectItem key={code} value={code}>
              {code}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
