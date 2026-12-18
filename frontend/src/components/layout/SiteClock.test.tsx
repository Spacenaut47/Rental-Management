import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import SiteClock from "./SiteClock";

describe("SiteClock", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("renders the current time in Asia/Kolkata with seconds, IST pill, and analog dial", () => {
    // 04:30:15 UTC is 10:00:15 AM in Asia/Kolkata (UTC+5:30).
    vi.setSystemTime(new Date("2026-01-15T04:30:15Z"));

    const { container } = render(<SiteClock />);

    expect(screen.getByText("10:00")).toBeInTheDocument();
    expect(screen.getByText(":15")).toBeInTheDocument();
    expect(screen.getByText("AM")).toBeInTheDocument();
    expect(screen.getByText("IST")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveAttribute(
      "aria-label",
      "Current time in India: 10:00 AM IST",
    );
    expect(container.querySelector("svg")).toBeInTheDocument();
  });

  it.each([
    ["2026-01-15T18:30:00Z", "12:00", "AM"],
    ["2026-01-15T06:30:00Z", "12:00", "PM"],
    ["2026-01-15T00:00:00Z", "05:30", "AM"],
  ])("formats %s as %s %s IST", (utc, expectedHm, expectedPeriod) => {
    vi.setSystemTime(new Date(utc));

    render(<SiteClock />);

    expect(screen.getByText(expectedHm)).toBeInTheDocument();
    expect(screen.getByText(expectedPeriod)).toBeInTheDocument();
  });

  it("updates every second on interval and cleans up on unmount", () => {
    vi.setSystemTime(new Date("2026-01-15T04:30:05Z"));
    const clearIntervalSpy = vi.spyOn(globalThis, "clearInterval");

    const { unmount } = render(<SiteClock />);
    expect(screen.getByText(":05")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(screen.getByText(":06")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(55_000);
    });
    expect(screen.getByText("10:01")).toBeInTheDocument();

    unmount();
    expect(clearIntervalSpy).toHaveBeenCalled();
  });

  it("keeps tabular numerals to avoid layout shift", () => {
    vi.setSystemTime(new Date("2026-01-15T04:30:00Z"));

    const { container } = render(<SiteClock />);

    expect(container.querySelector("time")).toHaveClass("tabular-nums");
  });

  it("opens the world-clock popover and switches between 12h and 24h formats", () => {
    // 13:45 UTC = 19:15 (07:15 PM) IST, Evening.
    vi.setSystemTime(new Date("2026-01-15T13:45:20Z"));

    render(<SiteClock />);

    fireEvent.click(screen.getByRole("button"));

    expect(screen.getByText("Evening")).toBeInTheDocument();
    expect(screen.getByText("UTC+05:30")).toBeInTheDocument();
    expect(screen.getByText("World clocks")).toBeInTheDocument();
    expect(screen.getByText("London")).toBeInTheDocument();
    expect(screen.getByText("New York")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "24h" }));

    expect(screen.getAllByText("19:15").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "24h" })).toHaveAttribute("aria-pressed", "true");
    expect(localStorage.getItem("rental-management:clock-format")).toBe("24h");
  });
});
