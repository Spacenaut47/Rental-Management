import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "./badge";
import type { BadgeVariantProps } from "./badge-variants";
import { Card } from "./card";
import { Skeleton } from "./skeleton";

type BadgeVariant = NonNullable<BadgeVariantProps["variant"]>;

export type StatCardDelta = {
  value: number;
  label: string;
  suffix?: string;
};

type StatCardProps = {
  label: string;
  value: number | undefined;
  hint: string;
  icon: LucideIcon;
  format?: (value: number) => string;
  delta?: StatCardDelta;
  trend?: number[];
  trendLabel?: string;
  to?: string;
  loading?: boolean;
};

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Animates between integer values (e.g. when a dashboard period changes).
 * Initial renders and non-integer values show immediately; reduced-motion
 * preferences disable the animation.
 */
function useAnimatedValue(value: number | undefined) {
  const [display, setDisplay] = useState(value);
  const previousRef = useRef(value);

  useEffect(() => {
    const from = previousRef.current;
    previousRef.current = value;

    if (
      from === undefined ||
      value === undefined ||
      from === value ||
      !Number.isInteger(from) ||
      !Number.isInteger(value) ||
      typeof requestAnimationFrame !== "function" ||
      prefersReducedMotion()
    ) {
      setDisplay(value);
      return;
    }

    let frame = 0;
    const startedAt = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / 450);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(from + (value - from) * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frame);
  }, [value]);

  return display;
}

function Sparkline({ points, label }: { points: number[]; label: string }) {
  if (points.length < 2) return null;

  const width = 96;
  const height = 32;
  const pad = 3;
  const max = Math.max(...points);
  const min = Math.min(...points);
  const range = max - min || 1;
  const coordinates = points.map((point, index) => {
    const x = pad + (index * (width - pad * 2)) / (points.length - 1);
    const y = height - pad - ((point - min) / range) * (height - pad * 2);
    return [x, y] as const;
  });
  const line = coordinates.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${pad},${height - pad} ${line} ${width - pad},${height - pad}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className="h-8 w-24 overflow-visible"
      preserveAspectRatio="none"
    >
      <polygon points={area} fill="var(--chart-1)" fillOpacity={0.12} />
      <polyline
        points={line}
        fill="none"
        stroke="var(--chart-1)"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function deltaVariant(delta: number): BadgeVariant {
  if (delta > 0) return "success";
  if (delta < 0) return "destructive";
  return "secondary";
}

export default function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  format,
  delta,
  trend,
  trendLabel,
  to,
  loading = false,
}: StatCardProps) {
  const displayValue = useAnimatedValue(value);

  if (loading) {
    return (
      <Card aria-busy="true" className="p-4">
        <span role="status" className="sr-only">
          Loading {label}…
        </span>
        <div className="flex items-start justify-between gap-3">
          <div className="w-full space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-8 w-28" />
            <Skeleton className="h-3 w-32" />
          </div>
          <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
        </div>
      </Card>
    );
  }

  const deltaText = delta
    ? `${delta.value > 0 ? "+" : ""}${delta.value.toFixed(1)}${delta.suffix ?? "%"} ${delta.label}`
    : null;

  const content = (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-muted-foreground">{label}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
            {displayValue === undefined ? "—" : format ? format(displayValue) : displayValue}
          </p>
        </div>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-dark">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {delta && deltaText ? (
          <Badge variant={deltaVariant(delta.value)}>
            {delta.value > 0 ? (
              <TrendingUp className="h-3 w-3" aria-hidden="true" />
            ) : delta.value < 0 ? (
              <TrendingDown className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Minus className="h-3 w-3" aria-hidden="true" />
            )}
            {deltaText}
          </Badge>
        ) : null}
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      {trend && trend.length > 1 ? (
        <div className="mt-auto pt-1">
          <Sparkline points={trend} label={trendLabel ?? `${label} trend`} />
        </div>
      ) : null}
    </div>
  );

  if (to) {
    return (
      <Card
        className={cn(
          "group relative overflow-hidden transition duration-150 hover:border-brand/40 hover:shadow-md focus-within:border-brand/40 focus-within:ring-2 focus-within:ring-brand/20",
        )}
      >
        {content}
        <Link
          to={to}
          aria-label={`View ${label}`}
          className="absolute inset-0 z-10 rounded-card focus-visible:ring-2 focus-visible:ring-brand/40"
        />
      </Card>
    );
  }

  return <Card className="overflow-hidden">{content}</Card>;
}
