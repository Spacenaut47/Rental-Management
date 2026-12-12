import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { Building2 } from "lucide-react";
import StatCard from "./StatCard";

describe("StatCard", () => {
  it("renders a metric with an icon", () => {
    render(<StatCard label="Properties" value={4} hint="Managed locations" icon={Building2} />);

    expect(screen.getByText("Properties")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(document.querySelector("svg")).toBeInTheDocument();
  });

  it("animates to the new value when the metric changes", () => {
    vi.useFakeTimers();
    try {
      const { rerender } = render(
        <StatCard label="Properties" value={4} hint="Managed locations" icon={Building2} />,
      );
      expect(screen.getByText("4")).toBeInTheDocument();

      act(() => {
        rerender(
          <StatCard label="Properties" value={12} hint="Managed locations" icon={Building2} />,
        );
      });
      act(() => {
        vi.advanceTimersByTime(500);
      });

      expect(screen.getByText("12")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows a placeholder while data is unavailable", () => {
    render(<StatCard label="Properties" value={undefined} hint="Loading" icon={Building2} />);

    expect(screen.getByText("—")).toBeInTheDocument();
  });
});
