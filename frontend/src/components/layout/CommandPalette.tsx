import { useEffect, useId, useMemo, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  Building2,
  DoorOpen,
  FileText,
  Keyboard,
  Monitor,
  Moon,
  Search,
  Sun,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { useTheme } from "../../hooks/useTheme";
import { navigationChordsForRole } from "../../hooks/useKeyboardShortcuts";
import { entityCode, hubHref, parseEntityCode, type EntityType } from "../../lib/entityCodes";
import { navigationFor } from "../../lib/navigation";
import {
  prefetchLeaseDetail,
  prefetchPropertyDetail,
  prefetchTenantDetail,
} from "../../lib/prefetch";
import { useSearchQuery } from "../../services/endpoints/searchApi";
import Modal from "../ui/Modal";

type PaletteItem = {
  key: string;
  label: string;
  hint: string;
  to?: string;
  onSelect?: () => void;
  icon: LucideIcon;
  entity?: { type: EntityType; id: number };
};

const recordIcons: Record<string, LucideIcon> = {
  Property: Building2,
  Tenant: Users,
  Unit: DoorOpen,
  Lease: FileText,
  Payment: Wallet,
};

function isSafeRelativePath(href: string): boolean {
  return href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/\\");
}

export default function CommandPalette({ onShowShortcuts }: { onShowShortcuts?: () => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [debouncedTerm, setDebouncedTerm] = useState("");
  const [active, setActive] = useState(0);
  const listboxId = useId();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { setTheme } = useTheme();
  const role = useAppSelector((state) => state.auth.user?.role);
  const term = query.trim();
  const canSearchRecords = role === "Admin" || role === "Manager";

  useEffect(() => {
    if (!open || !term || !canSearchRecords) return;
    const timer = window.setTimeout(() => setDebouncedTerm(term), 200);
    return () => window.clearTimeout(timer);
  }, [canSearchRecords, open, term]);

  const { data: records = [] } = useSearchQuery(debouncedTerm, {
    skip: !open || !term || !debouncedTerm || !canSearchRecords,
  });

  const results = useMemo<PaletteItem[]>(() => {
    const chordHints = new Map(
      navigationChordsForRole(role).map((chord) => [chord.to, `g ${chord.key}`]),
    );
    const sections: PaletteItem[] = navigationFor(role)
      .filter(
        (item) => !term || `${item.label} ${item.to}`.toLowerCase().includes(term.toLowerCase()),
      )
      .map((item) => ({
        key: `nav-${item.to}`,
        label: item.label,
        hint: chordHints.get(item.to) ?? item.to,
        to: item.to,
        icon: item.icon,
      }));

    if (onShowShortcuts && (!term || "keyboard shortcuts ?".includes(term.toLowerCase()))) {
      sections.push({
        key: "keyboard-shortcuts",
        label: "Keyboard shortcuts",
        hint: "?",
        icon: Keyboard,
        onSelect: onShowShortcuts,
      });
    }

    if (!term) return sections;

    const themeActions: PaletteItem[] = (
      [
        {
          key: "theme-light",
          label: "Switch to Light theme",
          hint: "Theme",
          icon: Sun,
          pref: "light",
        },
        {
          key: "theme-dark",
          label: "Switch to Dark theme",
          hint: "Theme",
          icon: Moon,
          pref: "dark",
        },
        {
          key: "theme-system",
          label: "Switch to System theme",
          hint: "Theme",
          icon: Monitor,
          pref: "system",
        },
      ] as const
    )
      .filter((item) => `${item.label} ${item.hint}`.toLowerCase().includes(term.toLowerCase()))
      .map((item) => ({
        key: item.key,
        label: item.label,
        hint: item.hint,
        icon: item.icon,
        onSelect: () => setTheme(item.pref),
      }));

    if (!canSearchRecords) return [...sections, ...themeActions];

    const safeRecords = records.filter((record) => isSafeRelativePath(record.href));
    const parsedCode = parseEntityCode(term);
    const matchingRecord = parsedCode
      ? safeRecords.find(
          (record) => record.entityType === parsedCode.entityType && record.id === parsedCode.id,
        )
      : undefined;

    const toRecordItem = (record: (typeof safeRecords)[number]): PaletteItem => ({
      key: `${record.entityType}-${record.id}`,
      label: record.title,
      hint: `${entityCode(record.entityType, record.id)} · ${record.entityType} · ${record.subtitle}`,
      to: record.href,
      icon: recordIcons[record.entityType] ?? Search,
      entity: { type: record.entityType, id: record.id },
    });

    const codeJumpItems: PaletteItem[] = parsedCode
      ? matchingRecord
        ? [toRecordItem(matchingRecord)]
        : [
            {
              key: `code-${parsedCode.entityType}-${parsedCode.id}`,
              label: `Open ${entityCode(parsedCode.entityType, parsedCode.id)}`,
              hint: `${parsedCode.entityType} · 360° hub`,
              to: hubHref(parsedCode.entityType, parsedCode.id),
              icon: recordIcons[parsedCode.entityType] ?? Search,
              entity: { type: parsedCode.entityType, id: parsedCode.id },
            },
          ]
      : [];

    const remainingRecordItems = safeRecords
      .filter((record) => record !== matchingRecord)
      .map(toRecordItem);

    return [...codeJumpItems, ...sections, ...remainingRecordItems, ...themeActions];
  }, [canSearchRecords, onShowShortcuts, records, role, setTheme, term]);

  useEffect(() => {
    const handleKey = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  const close = () => {
    setOpen(false);
    setQuery("");
    setDebouncedTerm("");
    setActive(0);
  };

  const select = (item: PaletteItem) => {
    if (item.onSelect) {
      item.onSelect();
      close();
      return;
    }
    if (!item.to || !isSafeRelativePath(item.to)) return;
    navigate(item.to);
    close();
  };

  const warmEntity = (entity?: { type: EntityType; id: number }) => {
    if (!entity) return;
    if (entity.type === "Property") prefetchPropertyDetail(dispatch, entity.id);
    else if (entity.type === "Tenant") prefetchTenantDetail(dispatch, entity.id);
    else if (entity.type === "Lease") prefetchLeaseDetail(dispatch, entity.id);
  };

  const handleInputKey = (event: KeyboardEvent<HTMLInputElement>) => {
    const current = Math.min(active, Math.max(results.length - 1, 0));
    if (event.key === "ArrowDown") {
      event.preventDefault();
      const nextIndex = Math.min(current + 1, results.length - 1);
      setActive(nextIndex);
      warmEntity(results[nextIndex]?.entity);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const nextIndex = Math.max(current - 1, 0);
      setActive(nextIndex);
      warmEntity(results[nextIndex]?.entity);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = results[current];
      if (item) select(item);
    }
  };

  const selected = Math.min(active, Math.max(results.length - 1, 0));
  const activeDescendant = results.length > 0 ? `${listboxId}-option-${selected}` : undefined;

  return (
    <>
      <button
        type="button"
        aria-label="Open command palette Ctrl K"
        aria-keyshortcuts="Control+K Meta+K"
        onClick={() => {
          setActive(0);
          setOpen(true);
        }}
        className="hidden items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted/60 px-3 py-1.5 text-xs text-muted-foreground transition hover:border-brand/30 hover:bg-surface-muted hover:text-ink focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none sm:inline-flex sm:w-64 lg:w-80"
      >
        <span className="flex min-w-0 items-center gap-2 truncate">
          <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">Open command palette</span>
        </span>{" "}
        <kbd
          aria-hidden="true"
          className="shrink-0 rounded bg-surface px-1.5 py-0.5 font-sans text-[10px] text-ink-soft ring-1 ring-border"
        >
          Ctrl K
        </kbd>
      </button>
      <Modal open={open} title="Command palette" onClose={close}>
        <label htmlFor="command-search" className="field-label">
          Search commands
        </label>
        <input
          id="command-search"
          role="combobox"
          aria-label="Search commands"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeDescendant}
          className="field-input"
          autoComplete="off"
          placeholder="Jump to a section, record, or code (e.g. LSE-2041)…"
          value={query}
          onChange={(event) => {
            const next = event.target.value;
            setQuery(next);
            if (!next.trim()) setDebouncedTerm("");
            setActive(0);
          }}
          onKeyDown={handleInputKey}
        />
        <div
          id={listboxId}
          className="mt-3 max-h-80 space-y-1 overflow-y-auto"
          role="listbox"
          aria-label="Command results"
        >
          {results.map((item, index) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                id={`${listboxId}-option-${index}`}
                type="button"
                role="option"
                aria-selected={index === selected}
                onClick={() => select(item)}
                onMouseEnter={() => {
                  setActive(index);
                  warmEntity(item.entity);
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition ${
                  index === selected
                    ? "bg-brand-soft text-brand-dark"
                    : "text-muted hover:bg-surface-muted"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                <span className="shrink-0 text-xs text-muted">{item.hint}</span>
              </button>
            );
          })}
          {results.length === 0 ? (
            <p className="px-3 py-4 text-sm text-muted">No sections or records found.</p>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
