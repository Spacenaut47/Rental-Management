import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import Button from "./Button";
import { Badge } from "./badge";
import { Input } from "./input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

export type ActiveFilterChip = {
  key: string;
  label: string;
  value: string;
  onRemove: () => void;
};

export type FilterOption = { value: string; label: string };

type FilterBarProps = {
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  searchInputId?: string;
  debounceMs?: number;
  children?: ReactNode;
  activeFilters?: ActiveFilterChip[];
  onClearAll?: () => void;
  clearAllLabel?: string;
  className?: string;
};

export default function FilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder,
  searchInputId,
  debounceMs = 250,
  children,
  activeFilters,
  onClearAll,
  clearAllLabel = "Clear all",
  className,
}: FilterBarProps) {
  const generatedSearchId = useId();
  const searchId = searchInputId ?? generatedSearchId;
  const [draft, setDraft] = useState(searchValue);
  const [prevSearchValue, setPrevSearchValue] = useState(searchValue);
  if (searchValue !== prevSearchValue) {
    setPrevSearchValue(searchValue);
    setDraft(searchValue);
  }

  const onSearchChangeRef = useRef(onSearchChange);
  useEffect(() => {
    onSearchChangeRef.current = onSearchChange;
  });

  useEffect(() => {
    if (draft === searchValue) return;
    if (debounceMs <= 0) {
      onSearchChangeRef.current(draft);
      return;
    }
    const timer = setTimeout(() => {
      onSearchChangeRef.current(draft);
    }, debounceMs);
    return () => clearTimeout(timer);
  }, [draft, searchValue, debounceMs]);

  const chips: ActiveFilterChip[] = [
    ...(searchValue
      ? [
          {
            key: "search",
            label: "Search",
            value: searchValue,
            onRemove: () => {
              setDraft("");
              onSearchChange("");
            },
          },
        ]
      : []),
    ...(activeFilters ?? []),
  ];

  return (
    <section
      aria-label="Filters"
      className={cn(
        "mb-4 min-w-0 rounded-card border border-line bg-surface p-3 shadow-xs",
        className,
      )}
    >
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft !== searchValue) onSearchChange(draft);
        }}
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="field min-w-0 flex-1 basis-56">
            <label htmlFor={searchId} className="sr-only">
              Search
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <Input
                id={searchId}
                type="search"
                aria-label="Search"
                placeholder={searchPlaceholder ?? "Search"}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                className="pl-9"
              />
            </div>
          </div>
          {children}
        </div>

        {chips.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line/70 pt-3">
            <span className="text-xs font-medium text-muted">Active filters</span>
            {chips.map((chip) => (
              <Badge key={chip.key} variant="secondary" className="gap-1 pr-1">
                <span className="max-w-[16rem] truncate">
                  {chip.label}: {chip.value}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${chip.label} filter`}
                  onClick={chip.onRemove}
                  className="rounded-full p-0.5 text-muted transition hover:bg-surface hover:text-ink focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </Badge>
            ))}
            {onClearAll ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDraft("");
                  onClearAll();
                }}
              >
                {clearAllLabel}
              </Button>
            ) : null}
          </div>
        ) : null}
      </form>
    </section>
  );
}

type FilterSelectProps = {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  options: readonly FilterOption[];
  allLabel?: string;
  disabled?: boolean;
  className?: string;
};

export function FilterSelect({
  label,
  value,
  onValueChange,
  options,
  allLabel = "All",
  disabled = false,
  className,
}: FilterSelectProps) {
  const id = useId();

  return (
    <div className={cn("field w-full min-w-0 sm:w-44", className)}>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <Select value={value} onValueChange={onValueChange} disabled={disabled}>
        <SelectTrigger id={id} aria-label={label} className="w-full min-w-0">
          <SelectValue placeholder={allLabel} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{allLabel}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
