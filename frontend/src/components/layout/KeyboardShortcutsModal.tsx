import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import { NAVIGATION_CHORDS } from "../../hooks/useKeyboardShortcuts";

const STATIC_SHORTCUTS = [
  { keys: ["?"], label: "Open keyboard shortcuts" },
  { keys: ["Ctrl", "K"], label: "Open command palette" },
] as const;

export default function KeyboardShortcutsModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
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
          <div className="my-1 border-t border-line" aria-hidden="true" />
          {NAVIGATION_CHORDS.map((chord) => (
            <div
              key={chord.key}
              className="flex items-center justify-between gap-3 rounded-md px-1 py-1.5"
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
      </DialogContent>
    </Dialog>
  );
}
