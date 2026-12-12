import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import SiteClock from "./SiteClock";

describe("SiteClock", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("renders the current time in Asia/Kolkata with an IST label and icon", () => {
    // 04:30 UTC is 10:00 in Asia/Kolkata (UTC+5:30).
    vi.setSystemTime(new Date("2026-01-15T04:30:00Z"));

    const { container } = render(<SiteClock />);

    expect(screen.getByText("10:00 AM")).toBeInTheDocument();
    expect(screen.getByText("IST")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveAttribute(
      "aria-label",
      "Current time in India: 10:00 AM IST",
    );
    expect(container.querySelector("svg")).toBeInTheDocument();
  });

  it.each([
    ["2026-01-15T18:30:00Z", "12:00 AM"],
    ["2026-01-15T06:30:00Z", "12:00 PM"],
    ["2026-01-15T00:00:00Z", "05:30 AM"],
  ])("formats %s as %s IST", (utc, expected) => {
    vi.setSystemTime(new Date(utc));

    render(<SiteClock />);

    expect(screen.getByText(expected)).toBeInTheDocument();
  });

  it("updates the displayed time on the interval and cleans up on unmount", () => {
    vi.setSystemTime(new Date("2026-01-15T04:30:00Z"));
    const clearIntervalSpy = vi.spyOn(globalThis, "clearInterval");

    const { unmount } = render(<SiteClock />);
    expect(screen.getByText("10:00 AM")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(61_000);
    });
    expect(screen.getByText("10:01 AM")).toBeInTheDocument();

    unmount();
    expect(clearIntervalSpy).toHaveBeenCalled();
  });

  it("keeps tabular numerals to avoid layout shift", () => {
    vi.setSystemTime(new Date("2026-01-15T04:30:00Z"));

    render(<SiteClock />);

    expect(screen.getByText("10:00 AM")).toHaveClass("tabular-nums");
  });
});
