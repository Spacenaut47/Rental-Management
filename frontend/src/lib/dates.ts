const utcDateFormatter = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const naiveIsoDateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;

/** Formats an ISO date/timestamp in UTC, returning `fallback` when empty or invalid. */
export function formatUtcDate(value: string | null | undefined, fallback = "—"): string {
  if (!value) return fallback;
  const normalized = naiveIsoDateTime.test(value) ? `${value}Z` : value;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return utcDateFormatter.format(parsed);
}
