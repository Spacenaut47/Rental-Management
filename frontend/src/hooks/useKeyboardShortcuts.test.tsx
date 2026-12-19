import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import useKeyboardShortcuts from "./useKeyboardShortcuts";

function Harness({ onOpenHelp }: { onOpenHelp: () => void }) {
  useKeyboardShortcuts({ onOpenHelp });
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

function renderHarness() {
  const onOpenHelp = vi.fn();
  render(
    <MemoryRouter initialEntries={["/"]}>
      <Harness onOpenHelp={onOpenHelp} />
    </MemoryRouter>,
  );
  return { onOpenHelp };
}

describe("useKeyboardShortcuts", () => {
  it("opens the help overlay on ?", () => {
    const { onOpenHelp } = renderHarness();

    fireEvent.keyDown(window, { key: "?" });

    expect(onOpenHelp).toHaveBeenCalledTimes(1);
  });

  it("navigates with a g chord", async () => {
    renderHarness();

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
});
