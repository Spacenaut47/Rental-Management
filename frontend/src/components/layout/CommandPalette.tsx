import { useDeferredValue, useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  Building2,
  DoorOpen,
  FileText,
  Search,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useAppSelector } from "../../app/hooks";
import { navigationFor } from "../../lib/navigation";
import { useSearchQuery } from "../../services/endpoints/searchApi";
import Modal from "../ui/Modal";

type PaletteItem = {
  key: string;
  label: string;
  hint: string;
  to: string;
  icon: LucideIcon;
};

const recordIcons: Record<string, LucideIcon> = {
  Property: Building2,
  Tenant: Users,
  Unit: DoorOpen,
  Lease: FileText,
  Payment: Wallet,
};

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const navigate = useNavigate();
  const role = useAppSelector((state) => state.auth.user?.role);
  const deferredQuery = useDeferredValue(query);
  const term = deferredQuery.trim();
  const canSearchRecords = role === "Admin" || role === "Manager";
  const { data: records = [] } = useSearchQuery(term, {
    skip: !open || !term || !canSearchRecords,
  });

  const results = useMemo<PaletteItem[]>(() => {
    const sections = navigationFor(role)
      .filter(
        (item) => !term || `${item.label} ${item.to}`.toLowerCase().includes(term.toLowerCase()),
      )
      .map((item) => ({
        key: `nav-${item.to}`,
        label: item.label,
        hint: item.to,
        to: item.to,
        icon: item.icon,
      }));

    if (!term || !canSearchRecords) return sections;

    return [
      ...sections,
      ...records.map((record) => ({
        key: `${record.entityType}-${record.id}`,
        label: record.title,
        hint: `${record.entityType} · ${record.subtitle}`,
        to: record.href,
        icon: recordIcons[record.entityType] ?? Search,
      })),
    ];
  }, [canSearchRecords, records, role, term]);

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
    setActive(0);
  };

  const select = (to: string) => {
    navigate(to);
    close();
  };

  const handleInputKey = (event: KeyboardEvent<HTMLInputElement>) => {
    const current = Math.min(active, Math.max(results.length - 1, 0));
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive(Math.min(current + 1, results.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive(Math.max(current - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = results[current];
      if (item) select(item.to);
    }
  };

  const selected = Math.min(active, Math.max(results.length - 1, 0));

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
        className="hidden items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-500 ring-1 ring-line transition hover:text-brand sm:flex"
      >
        <Search className="h-3.5 w-3.5" aria-hidden="true" />
        Open command palette{" "}
        <kbd
          aria-hidden="true"
          className="rounded bg-slate-100 px-1.5 py-0.5 font-sans text-[10px] text-slate-700"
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
          aria-label="Search commands"
          className="field-input"
          autoComplete="off"
          placeholder="Jump to a section or record…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={handleInputKey}
        />
        <div
          className="mt-3 max-h-80 space-y-1 overflow-y-auto"
          role="listbox"
          aria-label="Command results"
        >
          {results.map((item, index) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                role="option"
                aria-selected={index === selected}
                onClick={() => select(item.to)}
                onMouseEnter={() => setActive(index)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition ${
                  index === selected
                    ? "bg-brand-soft text-brand-dark"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                <span className="shrink-0 text-xs text-slate-600">{item.hint}</span>
              </button>
            );
          })}
          {results.length === 0 ? (
            <p className="px-3 py-4 text-sm text-slate-500">No sections or records found.</p>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
