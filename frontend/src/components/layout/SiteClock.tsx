import { useEffect, useState } from "react";
import { Check, Copy, Globe, Moon, Sun, Sunrise, Sunset } from "lucide-react";
import { Badge } from "../ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";

type ClockFormat = "12h" | "24h";

const CLOCK_FORMAT_STORAGE_KEY = "rental-management:clock-format";
const IST_TIMEZONE = "Asia/Kolkata";

const WORLD_ZONES = [
  { id: "Asia/Kolkata", label: "India", abbr: "IST" },
  { id: "UTC", label: "Coordinated Universal", abbr: "UTC" },
  { id: "Europe/London", label: "London", abbr: "UK" },
  { id: "America/New_York", label: "New York", abbr: "ET" },
] as const;

const compactDateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: IST_TIMEZONE,
  weekday: "short",
  month: "short",
  day: "numeric",
});

const fullDateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: IST_TIMEZONE,
  weekday: "long",
  month: "short",
  day: "numeric",
  year: "numeric",
});

function readClockFormat(): ClockFormat {
  try {
    return window.localStorage.getItem(CLOCK_FORMAT_STORAGE_KEY) === "24h" ? "24h" : "12h";
  } catch {
    return "12h";
  }
}

function getZoneParts(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);

  return {
    year: pick("year"),
    month: pick("month"),
    day: pick("day"),
    hour: pick("hour"),
    minute: pick("minute"),
    second: pick("second"),
  };
}

function formatDigitalParts(date: Date, timeZone: string, format: ClockFormat) {
  const { hour, minute, second } = getZoneParts(date, timeZone);
  const pad = (value: number) => String(value).padStart(2, "0");

  if (format === "24h") {
    return {
      hm: `${pad(hour)}:${pad(minute)}`,
      seconds: pad(second),
      period: "",
      full: `${pad(hour)}:${pad(minute)}:${pad(second)}`,
    };
  }

  const period = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  return {
    hm: `${pad(hour12)}:${pad(minute)}`,
    seconds: pad(second),
    period,
    full: `${pad(hour12)}:${pad(minute)} ${period}`,
  };
}

function getDayPart(hour: number) {
  if (hour >= 5 && hour < 12) return { label: "Morning", Icon: Sunrise };
  if (hour >= 12 && hour < 17) return { label: "Afternoon", Icon: Sun };
  if (hour >= 17 && hour < 21) return { label: "Evening", Icon: Sunset };
  return { label: "Night", Icon: Moon };
}

function getRelativeDayLabel(
  zoneParts: ReturnType<typeof getZoneParts>,
  istParts: ReturnType<typeof getZoneParts>,
) {
  const zoneDay = Date.UTC(zoneParts.year, zoneParts.month - 1, zoneParts.day);
  const istDay = Date.UTC(istParts.year, istParts.month - 1, istParts.day);
  if (zoneDay < istDay) return "Yesterday";
  if (zoneDay > istDay) return "Tomorrow";
  return "Today";
}

function handCoordinates(angleDeg: number, radius: number, center = 50) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: center + radius * Math.cos(rad),
    y: center + radius * Math.sin(rad),
  };
}

function AnalogFace({
  hour,
  minute,
  second,
  size,
  showTicks = false,
}: {
  hour: number;
  minute: number;
  second: number;
  size: number;
  showTicks?: boolean;
}) {
  const hourAngle = ((hour % 12) + minute / 60) * 30;
  const minuteAngle = (minute + second / 60) * 6;
  const secondAngle = second * 6;

  const hourEnd = handCoordinates(hourAngle, showTicks ? 22 : 24);
  const minuteEnd = handCoordinates(minuteAngle, showTicks ? 33 : 35);
  const secondEnd = handCoordinates(secondAngle, 36);

  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      aria-hidden="true"
      className="shrink-0 overflow-visible"
    >
      <circle
        cx="50"
        cy="50"
        r="46"
        fill="var(--surface)"
        stroke="currentColor"
        strokeOpacity={showTicks ? 0.22 : 0.45}
        strokeWidth={showTicks ? 2 : 5}
      />
      {showTicks
        ? Array.from({ length: 12 }, (_, index) => {
            const angle = index * 30;
            const inner = handCoordinates(angle, index % 3 === 0 ? 36 : 39);
            const outer = handCoordinates(angle, 42);
            return (
              <line
                key={index}
                x1={inner.x}
                y1={inner.y}
                x2={outer.x}
                y2={outer.y}
                stroke="currentColor"
                strokeOpacity={index % 3 === 0 ? 0.65 : 0.3}
                strokeWidth={index % 3 === 0 ? 2.5 : 1.5}
                strokeLinecap="round"
              />
            );
          })
        : null}
      <line
        x1="50"
        y1="50"
        x2={hourEnd.x}
        y2={hourEnd.y}
        stroke="currentColor"
        strokeWidth={showTicks ? 4.5 : 7}
        strokeLinecap="round"
      />
      <line
        x1="50"
        y1="50"
        x2={minuteEnd.x}
        y2={minuteEnd.y}
        stroke="currentColor"
        strokeWidth={showTicks ? 3 : 5.5}
        strokeLinecap="round"
      />
      <line
        x1="50"
        y1="50"
        x2={secondEnd.x}
        y2={secondEnd.y}
        stroke="var(--brand)"
        strokeWidth={showTicks ? 2 : 4}
        strokeLinecap="round"
      />
      <circle cx="50" cy="50" r={showTicks ? 3.5 : 5} fill="var(--brand)" />
    </svg>
  );
}

/**
 * Interactive live navbar clock centered on India Standard Time (IST) with
 * per-second updates, analog watch dial, 12h/24h toggle, UTC copy, and world
 * timezones inside a popover.
 */
export default function SiteClock() {
  const [now, setNow] = useState(() => new Date());
  const [format, setFormat] = useState<ClockFormat>(() => readClockFormat());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 1_000);
    return () => clearInterval(interval);
  }, []);

  const updateFormat = (next: ClockFormat) => {
    setFormat(next);
    try {
      window.localStorage.setItem(CLOCK_FORMAT_STORAGE_KEY, next);
    } catch {
      // Storage may be disabled in private mode; preference remains active in state.
    }
  };

  const handleCopyUtc = async () => {
    try {
      await navigator.clipboard?.writeText(now.toISOString());
      setCopied(true);
      setTimeout(() => setCopied(false), 1_500);
    } catch {
      // Ignore clipboard failures in restricted browser contexts.
    }
  };

  const istParts = getZoneParts(now, IST_TIMEZONE);
  const istDisplay = formatDigitalParts(now, IST_TIMEZONE, format);
  const compactDate = compactDateFormatter.format(now);
  const fullDate = fullDateFormatter.format(now);
  const dayPart = getDayPart(istParts.hour);
  const DayPartIcon = dayPart.Icon;
  const accessibleLabel = `Current time in India: ${istDisplay.full} IST`;

  return (
    <span className="inline-flex shrink-0" role="timer" aria-label={accessibleLabel}>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            title={`${accessibleLabel} — Click for world clocks`}
            className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-muted/70 px-2.5 py-1 text-xs font-medium text-ink shadow-xs transition hover:border-brand/30 hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
          >
            <span className="hidden text-muted min-[480px]:inline-flex">
              <AnalogFace
                hour={istParts.hour}
                minute={istParts.minute}
                second={istParts.second}
                size={16}
              />
            </span>
            <time dateTime={now.toISOString()} className="inline-flex items-baseline tabular-nums">
              <span>{istDisplay.hm}</span>
              <span className="text-[11px] text-muted-foreground">:{istDisplay.seconds}</span>
              {istDisplay.period ? <span className="ml-1"> {istDisplay.period}</span> : null}
            </time>
            <span className="hidden text-muted-foreground xl:inline">{compactDate}</span>
            <span className="hidden rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-brand-dark sm:inline">
              IST
            </span>
          </button>
        </PopoverTrigger>

        <PopoverContent align="end" className="w-80 overflow-hidden p-0">
          <div className="flex items-center gap-4 bg-surface-muted/40 p-4 text-ink">
            <AnalogFace
              hour={istParts.hour}
              minute={istParts.minute}
              second={istParts.second}
              size={84}
              showTicks
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="secondary" className="gap-1">
                  <DayPartIcon className="h-3 w-3" aria-hidden="true" />
                  {dayPart.label}
                </Badge>
                <span className="text-[11px] font-medium text-muted-foreground">UTC+05:30</span>
              </div>
              <p className="text-2xl font-semibold tracking-tight tabular-nums text-ink">
                {istDisplay.hm}
                <span className="text-base font-medium text-muted-foreground">
                  :{istDisplay.seconds}
                </span>
                {istDisplay.period ? (
                  <span className="ml-1.5 text-sm font-medium text-muted-foreground">
                    {istDisplay.period}
                  </span>
                ) : null}
              </p>
              <p className="text-xs text-muted-foreground">{fullDate}</p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-y border-border px-4 py-2.5">
            <div
              role="group"
              aria-label="Clock format"
              className="inline-flex rounded-lg border border-border bg-surface-muted/50 p-0.5"
            >
              {(["12h", "24h"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={format === option}
                  onClick={() => updateFormat(option)}
                  className={
                    format === option
                      ? "rounded-md bg-surface px-2 py-0.5 text-xs font-medium text-ink shadow-xs"
                      : "rounded-md px-2 py-0.5 text-xs font-medium text-muted-foreground hover:text-ink"
                  }
                >
                  {option}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void handleCopyUtc()}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition hover:bg-surface-muted hover:text-ink focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy UTC
                </>
              )}
            </button>
          </div>

          <div className="space-y-1 p-3">
            <div className="flex items-center gap-1.5 px-2 pb-1 text-xs font-medium text-muted-foreground">
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              <span>World clocks</span>
            </div>
            {WORLD_ZONES.map((zone) => {
              const zoneParts = getZoneParts(now, zone.id);
              const zoneDisplay = formatDigitalParts(now, zone.id, format);
              const ZoneIcon = getDayPart(zoneParts.hour).Icon;
              const dayLabel = getRelativeDayLabel(zoneParts, istParts);

              return (
                <div
                  key={zone.id}
                  className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-surface-muted/50"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <ZoneIcon className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                    <span className="truncate font-medium text-ink">{zone.label}</span>
                    <span className="rounded bg-surface-muted px-1 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {zone.abbr}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-[11px] text-muted-foreground">{dayLabel}</span>
                    <span className="font-medium tabular-nums text-ink">
                      {zoneDisplay.hm}
                      {zoneDisplay.period ? ` ${zoneDisplay.period}` : ""}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>
    </span>
  );
}
