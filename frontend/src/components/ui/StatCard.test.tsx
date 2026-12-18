import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { Building2 } from "lucide-react";
import StatCard from "./StatCard";
import { authState, renderWithProviders } from "../../test/utils";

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

  it("shows skeleton state while loading", () => {
    render(
      <StatCard label="Properties" value={undefined} hint="Loading" icon={Building2} loading />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Loading Properties…");
    expect(screen.getByRole("status").parentElement).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByText("—")).not.toBeInTheDocument();
  });

  it("renders a trend delta badge", () => {
    render(
      <StatCard
        label="Properties"
        value={4}
        hint="Managed locations"
        icon={Building2}
        delta={{ value: 4.2, label: "vs last month" }}
      />,
    );

    expect(screen.getByText("+4.2% vs last month")).toBeInTheDocument();
  });

  it("renders a negative delta badge", () => {
    render(
      <StatCard
        label="Properties"
        value={4}
        hint="Managed locations"
        icon={Building2}
        delta={{ value: -3.1, label: "vs last month" }}
      />,
    );

    expect(screen.getByText("-3.1% vs last month")).toBeInTheDocument();
  });

  it("renders a sparkline with an accessible label", () => {
    render(
      <StatCard
        label="Collected"
        value={100}
        hint="Expected"
        icon={Building2}
        trend={[10, 30, 20]}
        trendLabel="Monthly collected trend"
      />,
    );

    expect(screen.getByRole("img", { name: "Monthly collected trend" })).toBeInTheDocument();
  });

  it("links to the relevant section when a destination is provided", () => {
    renderWithProviders(
      <StatCard
        label="Properties"
        value={4}
        hint="Managed locations"
        icon={Building2}
        to="/properties"
      />,
      { auth: authState("Admin") },
    );

    expect(screen.getByRole("link", { name: "View Properties" })).toHaveAttribute(
      "href",
      "/properties",
    );
  });
});
