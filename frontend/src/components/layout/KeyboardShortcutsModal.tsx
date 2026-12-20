import type { Role } from "../../types/auth";
import { Checkbox } from "../ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import {
  navigationChordsForRole,
  setKeyboardShortcutsEnabled,
  useKeyboardShortcutsEnabled,
} from "../../hooks/useKeyboardShortcuts";

const STATIC_SHORTCUTS = [
  { keys: ["?"], label: "Open keyboard shortcuts" },
  { keys: ["Ctrl", "K"], label: "Open command palette" },
] as const;

export default function KeyboardShortcutsModal({
  open,
  onOpenChange,
  role = null,
  returnFocusTo = null,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role?: Role | null;
  returnFocusTo?: HTMLElement | null;
}) {
  const shortcutsEnabled = useKeyboardShortcutsEnabled();
  const navigationChords = navigationChordsForRole(role);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          if (returnFocusTo?.isConnected) {
            event.preventDefault();
            returnFocusTo.focus();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            Navigate quickly without leaving the keyboard. Shortcuts are ignored while typing in a
            form field.
          </DialogDescription>
        </DialogHeader>
        <dl className="grid gap-2 text-sm">
          {STATIC_SHORTCUTS.map((shortcut) => (
            <div
              key={shortcut.label}
              className="flex items-center justify-between gap-3 rounded-md px-1 py-1.5"
            >
              <dt className="text-ink-soft">{shortcut.label}</dt>
              <dd className="flex shrink-0 gap-1">
                {shortcut.keys.map((key) => (
                  <kbd
                    key={key}
                    className="rounded bg-surface-muted px-1.5 py-0.5 font-sans text-[11px] text-ink ring-1 ring-border"
                  >
                    {key}
                  </kbd>
                ))}
              </dd>
            </div>
          ))}
          {navigationChords.map((chord, index) => (
            <div
              key={chord.key}
              className={
                index === 0
                  ? "mt-2 flex items-center justify-between gap-3 rounded-md border-t border-line px-1 pt-3 pb-1.5"
                  : "flex items-center justify-between gap-3 rounded-md px-1 py-1.5"
              }
            >
              <dt className="text-ink-soft">Go to {chord.label}</dt>
              <dd className="flex shrink-0 gap-1">
                <kbd className="rounded bg-surface-muted px-1.5 py-0.5 font-sans text-[11px] text-ink ring-1 ring-border">
                  g
                </kbd>
                <kbd className="rounded bg-surface-muted px-1.5 py-0.5 font-sans text-[11px] text-ink ring-1 ring-border">
                  {chord.key}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
          <label htmlFor="keyboard-shortcuts-enabled" className="text-sm text-ink-soft">
            Enable ? and g shortcuts
          </label>
          <Checkbox
            id="keyboard-shortcuts-enabled"
            aria-label="Enable ? and g shortcuts"
            checked={shortcutsEnabled}
            onCheckedChange={(checked) => setKeyboardShortcutsEnabled(checked === true)}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
