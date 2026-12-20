import { useEffect, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import type { Role } from "../types/auth";

export type NavigationChord = { key: string; to: string; label: string };

/** `g`-prefixed navigation chords, shown in the help overlay. */
export const NAVIGATION_CHORDS: ReadonlyArray<NavigationChord> = [
  { key: "d", to: "/", label: "Dashboard" },
  { key: "p", to: "/properties", label: "Properties" },
  { key: "u", to: "/units", label: "Units" },
  { key: "t", to: "/tenants", label: "Tenants" },
  { key: "l", to: "/leases", label: "Leases" },
  { key: "m", to: "/maintenance", label: "Maintenance" },
];

const STAFF_ROLES: ReadonlyArray<Role> = ["Admin", "Manager", "Staff"];

/** Navigation chords available to a role; tenants and signed-out users get none. */
export function navigationChordsForRole(role?: Role | null): ReadonlyArray<NavigationChord> {
  return role && STAFF_ROLES.includes(role) ? NAVIGATION_CHORDS : [];
}

const SHORTCUTS_ENABLED_STORAGE_KEY = "rm_keyboard_shortcuts_enabled";

function readStoredShortcutsEnabled(): boolean {
  try {
    return window.localStorage.getItem(SHORTCUTS_ENABLED_STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

let shortcutsEnabled = readStoredShortcutsEnabled();
const shortcutsListeners = new Set<() => void>();

export const getKeyboardShortcutsEnabled = (): boolean => shortcutsEnabled;

export const setKeyboardShortcutsEnabled = (enabled: boolean): void => {
  if (shortcutsEnabled === enabled) return;
  shortcutsEnabled = enabled;
  try {
    window.localStorage.setItem(SHORTCUTS_ENABLED_STORAGE_KEY, String(enabled));
  } catch {
    // Storage may be unavailable in private browsing or tests.
  }
  shortcutsListeners.forEach((listener) => listener());
};

const subscribeShortcuts = (listener: () => void) => {
  shortcutsListeners.add(listener);
  return () => {
    shortcutsListeners.delete(listener);
  };
};

/** Subscribes to the user's preference for enabling `?` and `g` character shortcuts. */
export function useKeyboardShortcutsEnabled(): boolean {
  return useSyncExternalStore(subscribeShortcuts, getKeyboardShortcutsEnabled, () => true);
}

const CHORD_TIMEOUT_MS = 1500;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;
}

type KeyboardShortcutOptions = {
  onOpenHelp: () => void;
  enabled?: boolean;
  role?: Role | null;
};

/**
 * Global shortcuts: `?` opens the help overlay and `g` followed by a key
 * navigates. Keystrokes inside form fields or contenteditable regions are
 * ignored so typing never triggers navigation. Listeners are only attached
 * for signed-in users, navigation chords are limited to staff roles, and
 * users can disable the character shortcuts from the help dialog.
 */
export default function useKeyboardShortcuts({
  onOpenHelp,
  enabled = true,
  role = null,
}: KeyboardShortcutOptions): void {
  const navigate = useNavigate();

  useEffect(() => {
    if (!enabled) return;

    const chords = navigationChordsForRole(role);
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
      if (!getKeyboardShortcutsEnabled()) return;
      if (event.defaultPrevented || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;

      const key = event.key.toLowerCase();

      if (chordPending) {
        resetChord();
        const destination = chords.find((chord) => chord.key === key);
        if (destination) {
          event.preventDefault();
          void Promise.resolve(navigate(destination.to)).catch(() => undefined);
        }
        return;
      }

      if (key === "g") {
        if (chords.length === 0) return;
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
  }, [enabled, navigate, onOpenHelp, role]);
}
