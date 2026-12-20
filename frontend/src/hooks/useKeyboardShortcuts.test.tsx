import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "../types/auth";
import useKeyboardShortcuts, {
  NAVIGATION_CHORDS,
  getKeyboardShortcutsEnabled,
  navigationChordsForRole,
  setKeyboardShortcutsEnabled,
} from "./useKeyboardShortcuts";

function Harness({
  onOpenHelp,
  role = "Admin",
  enabled = true,
}: {
  onOpenHelp: () => void;
  role?: Role | null;
  enabled?: boolean;
}) {
  useKeyboardShortcuts({ onOpenHelp, role, enabled });
  return (
    <>
      <input aria-label="Title" />
      <Routes>
        <Route path="/" element={<p>Home page</p>} />
        <Route path="/properties" element={<p>Properties page</p>} />
      </Routes>
    </>
  );
}

function renderHarness(options: { role?: Role | null; enabled?: boolean } = {}) {
  const onOpenHelp = vi.fn();
  const view = render(
    <MemoryRouter initialEntries={["/"]}>
      <Harness onOpenHelp={onOpenHelp} {...options} />
    </MemoryRouter>,
  );
  return { onOpenHelp, ...view };
}

describe("useKeyboardShortcuts", () => {
  beforeEach(() => {
    setKeyboardShortcutsEnabled(true);
  });

  afterEach(() => {
    setKeyboardShortcutsEnabled(true);
    vi.useRealTimers();
  });

  it("opens the help overlay on ? including Shift+?", () => {
    const { onOpenHelp } = renderHarness();

    fireEvent.keyDown(window, { key: "?" });
    fireEvent.keyDown(window, { key: "?", shiftKey: true });

    expect(onOpenHelp).toHaveBeenCalledTimes(2);
  });

  it("navigates with a g chord for staff roles", async () => {
    renderHarness({ role: "Manager" });

    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "p" });

    expect(await screen.findByText("Properties page")).toBeInTheDocument();
  });

  it("ignores keystrokes while typing in a form field", () => {
    const { onOpenHelp } = renderHarness();
    const input = screen.getByLabelText("Title");

    fireEvent.keyDown(input, { key: "g" });
    fireEvent.keyDown(input, { key: "p" });
    fireEvent.keyDown(input, { key: "?" });

    expect(screen.getByText("Home page")).toBeInTheDocument();
    expect(onOpenHelp).not.toHaveBeenCalled();
  });

  it("ignores modified, repeated, and already-handled keystrokes", () => {
    const { onOpenHelp } = renderHarness();

    fireEvent.keyDown(window, { key: "?", ctrlKey: true });
    fireEvent.keyDown(window, { key: "?", metaKey: true });
    fireEvent.keyDown(window, { key: "?", altKey: true });
    fireEvent.keyDown(window, { key: "?", repeat: true });

    const handled = new KeyboardEvent("keydown", { key: "?", cancelable: true });
    handled.preventDefault();
    window.dispatchEvent(handled);

    expect(onOpenHelp).not.toHaveBeenCalled();
  });

  it("does not attach listeners when disabled", () => {
    const { onOpenHelp } = renderHarness({ enabled: false });

    fireEvent.keyDown(window, { key: "?" });
    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "p" });

    expect(onOpenHelp).not.toHaveBeenCalled();
    expect(screen.getByText("Home page")).toBeInTheDocument();
  });

  it("gives tenants help but no navigation chords", () => {
    const { onOpenHelp } = renderHarness({ role: "Tenant" });

    fireEvent.keyDown(window, { key: "?" });
    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "p" });

    expect(onOpenHelp).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Home page")).toBeInTheDocument();
  });

  it("respects the user's preference to disable character shortcuts", () => {
    setKeyboardShortcutsEnabled(false);
    const { onOpenHelp } = renderHarness();

    fireEvent.keyDown(window, { key: "?" });
    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "p" });

    expect(getKeyboardShortcutsEnabled()).toBe(false);
    expect(localStorage.getItem("rm_keyboard_shortcuts_enabled")).toBe("false");
    expect(onOpenHelp).not.toHaveBeenCalled();
    expect(screen.getByText("Home page")).toBeInTheDocument();
  });

  it("ignores chord keys without a preceding g and resets after another key", () => {
    renderHarness();

    fireEvent.keyDown(window, { key: "p" });
    expect(screen.getByText("Home page")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "x" });
    fireEvent.keyDown(window, { key: "p" });
    expect(screen.getByText("Home page")).toBeInTheDocument();
  });

  it("expires a pending chord and clears the timer on unmount", () => {
    vi.useFakeTimers();
    const first = renderHarness();

    fireEvent.keyDown(window, { key: "g" });
    act(() => {
      vi.advanceTimersByTime(1600);
    });
    fireEvent.keyDown(window, { key: "p" });
    expect(screen.getByText("Home page")).toBeInTheDocument();
    first.unmount();

    const second = renderHarness();
    fireEvent.keyDown(window, { key: "g" });
    second.unmount();
  });

  it("filters navigation chords by role", () => {
    expect(navigationChordsForRole("Admin")).toEqual(NAVIGATION_CHORDS);
    expect(navigationChordsForRole("Manager")).toEqual(NAVIGATION_CHORDS);
    expect(navigationChordsForRole("Staff")).toEqual(NAVIGATION_CHORDS);
    expect(navigationChordsForRole("Tenant")).toEqual([]);
    expect(navigationChordsForRole(null)).toEqual([]);
    expect(navigationChordsForRole(undefined)).toEqual([]);
  });
});
