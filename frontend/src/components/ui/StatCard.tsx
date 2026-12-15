import { useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";

type StatCardProps = {
  label: string;
  value: number | undefined;
  hint: string;
  icon: LucideIcon;
  format?: (value: number) => string;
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

export default function StatCard({ label, value, hint, icon: Icon, format }: StatCardProps) {
  const displayValue = useAnimatedValue(value);

  return (
    <div className="panel flex items-center justify-between gap-4 p-4">
      <div>
        <p className="text-sm text-muted">{label}</p>
        <p className="mt-1 text-2xl font-semibold tabular-nums">
          {displayValue === undefined ? "—" : format ? format(displayValue) : displayValue}
        </p>
        <p className="mt-1 text-xs text-muted">{hint}</p>
      </div>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-dark">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
    </div>
  );
}
