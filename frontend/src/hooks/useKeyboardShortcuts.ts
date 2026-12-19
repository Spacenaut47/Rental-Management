import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

/** `g`-prefixed navigation chords, shown in the help overlay. */
export const NAVIGATION_CHORDS: ReadonlyArray<{ key: string; to: string; label: string }> = [
  { key: "d", to: "/", label: "Dashboard" },
  { key: "p", to: "/properties", label: "Properties" },
  { key: "u", to: "/units", label: "Units" },
  { key: "t", to: "/tenants", label: "Tenants" },
  { key: "l", to: "/leases", label: "Leases" },
  { key: "m", to: "/maintenance", label: "Maintenance" },
];

const CHORD_TIMEOUT_MS = 1500;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;
}

type KeyboardShortcutOptions = {
  onOpenHelp: () => void;
};

/**
 * Global shortcuts: `?` opens the help overlay and `g` followed by a key
 * navigates. Keystrokes inside form fields or contenteditable regions are
 * ignored so typing never triggers navigation.
 */
export default function useKeyboardShortcuts({ onOpenHelp }: KeyboardShortcutOptions): void {
  const navigate = useNavigate();

  useEffect(() => {
    let chordPending = false;
    let chordTimer: number | undefined;

    const resetChord = () => {
      chordPending = false;
      if (chordTimer !== undefined) {
        window.clearTimeout(chordTimer);
        chordTimer = undefined;
      }
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;

      const key = event.key.toLowerCase();

      if (chordPending) {
        resetChord();
        const destination = NAVIGATION_CHORDS.find((chord) => chord.key === key);
        if (destination) {
          event.preventDefault();
          navigate(destination.to);
        }
        return;
      }

      if (key === "g") {
        chordPending = true;
        chordTimer = window.setTimeout(resetChord, CHORD_TIMEOUT_MS);
        return;
      }

      if (event.key === "?") {
        event.preventDefault();
        onOpenHelp();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      resetChord();
    };
  }, [navigate, onOpenHelp]);
}
