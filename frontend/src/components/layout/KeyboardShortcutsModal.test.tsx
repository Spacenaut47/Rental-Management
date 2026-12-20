import { useState } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import KeyboardShortcutsModal from "./KeyboardShortcutsModal";
import {
  getKeyboardShortcutsEnabled,
  setKeyboardShortcutsEnabled,
} from "../../hooks/useKeyboardShortcuts";
import { renderWithProviders } from "../../test/utils";
import type { Role } from "../../types/auth";

const ADMIN_ROLE: Role = "Admin";
const TENANT_ROLE: Role = "Tenant";

function FocusHarness({ returnFocusTo = null }: { returnFocusTo?: "trigger" | null }) {
  const [open, setOpen] = useState(false);
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  return (
    <>
      <button ref={setTrigger} type="button" onClick={() => setOpen(true)}>
        Open help
      </button>
      <KeyboardShortcutsModal
        open={open}
        onOpenChange={setOpen}
        role={ADMIN_ROLE}
        returnFocusTo={returnFocusTo === "trigger" ? trigger : null}
      />
    </>
  );
}

describe("KeyboardShortcutsModal", () => {
  beforeEach(() => {
    setKeyboardShortcutsEnabled(true);
  });

  afterEach(() => {
    setKeyboardShortcutsEnabled(true);
  });

  it("renders valid description-list rows and staff navigation chords", () => {
    renderWithProviders(<KeyboardShortcutsModal open onOpenChange={vi.fn()} role={ADMIN_ROLE} />);

    const dialog = screen.getByRole("dialog", { name: "Keyboard shortcuts" });
    expect(within(dialog).getByText("Go to Dashboard")).toBeInTheDocument();
    expect(within(dialog).getByText("Go to Maintenance")).toBeInTheDocument();

    const list = dialog.querySelector("dl");
    expect(list).not.toBeNull();
    const rows = Array.from(list!.children);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.tagName).toBe("DIV");
      expect(row.querySelector("dt")).not.toBeNull();
      expect(row.querySelector("dd")).not.toBeNull();
    }
  });

  it("hides navigation chords for tenants", () => {
    renderWithProviders(<KeyboardShortcutsModal open onOpenChange={vi.fn()} role={TENANT_ROLE} />);

    expect(screen.queryByText(/^Go to /)).not.toBeInTheDocument();
    expect(screen.getByText("Open keyboard shortcuts")).toBeInTheDocument();
    expect(screen.getByText("Open command palette")).toBeInTheDocument();
  });

  it("toggles and persists the character shortcut preference", async () => {
    const { user } = renderWithProviders(
      <KeyboardShortcutsModal open onOpenChange={vi.fn()} role={ADMIN_ROLE} />,
    );
    const checkbox = screen.getByRole("checkbox", { name: "Enable ? and g shortcuts" });
    expect(checkbox).toBeChecked();

    await user.click(checkbox);
    expect(checkbox).not.toBeChecked();
    expect(getKeyboardShortcutsEnabled()).toBe(false);
    expect(localStorage.getItem("rm_keyboard_shortcuts_enabled")).toBe("false");

    await user.click(checkbox);
    expect(checkbox).toBeChecked();
    expect(getKeyboardShortcutsEnabled()).toBe(true);
    expect(localStorage.getItem("rm_keyboard_shortcuts_enabled")).toBe("true");
  });

  it("returns focus to the previously focused element on close", async () => {
    const { user } = renderWithProviders(<FocusHarness returnFocusTo="trigger" />);
    const trigger = screen.getByRole("button", { name: "Open help" });

    await user.click(trigger);
    expect(screen.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Keyboard shortcuts" })).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("closes cleanly without a return focus target", async () => {
    const { user } = renderWithProviders(<FocusHarness returnFocusTo={null} />);
    const trigger = screen.getByRole("button", { name: "Open help" });

    await user.click(trigger);
    expect(screen.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeInTheDocument();
    await user.keyboard("{Escape}");

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Keyboard shortcuts" })).not.toBeInTheDocument(),
    );
  });
});
