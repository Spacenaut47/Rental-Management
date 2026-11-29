import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { useAppSelector } from "../../app/hooks";
import { navigationFor } from "../../lib/navigation";
import Modal from "../ui/Modal";

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const navigate = useNavigate();
  const role = useAppSelector((state) => state.auth.user?.role);

  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    const items = navigationFor(role);
    return term
      ? items.filter((item) => `${item.label} ${item.to}`.toLowerCase().includes(term))
      : items;
  }, [query, role]);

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
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, results.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = results[active];
      if (item) select(item.to);
    }
  };

  return (
    <>
      <button
        type="button"
        aria-label="Open command palette"
        onClick={() => { setActive(0); setOpen(true); }}
        className="hidden items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-500 ring-1 ring-line transition hover:text-brand sm:flex"
      >
        <Search className="h-3.5 w-3.5" aria-hidden="true" />
        Quick search
        <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-sans text-[10px]">Ctrl K</kbd>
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
          placeholder="Jump to a section…"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setActive(0); }}
          onKeyDown={handleInputKey}
        />
        <ul className="mt-3 space-y-1" role="listbox" aria-label="Navigation results">
          {results.map((item, index) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <button
                  type="button"
                  role="option"
                  aria-selected={index === active}
                  onClick={() => select(item.to)}
                  onMouseEnter={() => setActive(index)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition ${
                    index === active ? "bg-brand-soft text-brand-dark" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="flex-1">{item.label}</span>
                  <span className="text-xs text-slate-400">{item.to}</span>
                </button>
              </li>
            );
          })}
          {results.length === 0 ? <li className="px-3 py-4 text-sm text-slate-500">No sections found.</li> : null}
        </ul>
      </Modal>
    </>
  );
}
