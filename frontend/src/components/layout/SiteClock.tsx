import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

const timeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

/**
 * Subtle live clock showing the current time in India (IST). Updates every
 * 30 seconds; the time itself stays visible on small screens while secondary
 * details (the icon below 480px, the IST label below `sm`) collapse.
 */
export default function SiteClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(interval);
  }, []);

  const time = timeFormatter.format(now);

  return (
    <span
      className="flex shrink-0 items-center gap-1.5 text-muted"
      role="timer"
      aria-label={`Current time in India: ${time} IST`}
      title={`Current time in India: ${time} IST`}
    >
      <Clock className="hidden h-4 w-4 shrink-0 min-[480px]:block" aria-hidden="true" />
      <time dateTime={now.toISOString()} className="tabular-nums">
        {time}
      </time>
      <span className="hidden text-xs sm:inline">IST</span>
    </span>
  );
}
