import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import OverviewPage from "./OverviewPage";
import { authState, renderWithProviders } from "../test/utils";

describe("OverviewPage", () => {
  it("renders the editorial landing deck and sign-in links for signed-out visitors", () => {
    renderWithProviders(<OverviewPage />, {
      auth: { token: null, user: null },
      route: "/overview",
    });

    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent("Architectural clarity for modern rental portfolios.");

    expect(screen.getByRole("link", { name: "Sign In to Workspace" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(screen.getAllByRole("link", { name: "Accept Invitation" })[0]).toHaveAttribute(
      "href",
      "/accept-invitation",
    );
    expect(screen.getByText("RBAC Roles")).toBeInTheDocument();
    expect(screen.getByText("Operations Console")).toBeInTheDocument();
    expect(screen.getByText("Tenant Self-Service")).toBeInTheDocument();
  });

  it("switches interactive product deck module tabs cleanly", async () => {
    const { user } = renderWithProviders(<OverviewPage />, {
      auth: { token: null, user: null },
      route: "/overview",
    });

    expect(
      screen.getByText("Real-time portfolio telemetry without spreadsheet sprawl."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Maintenance" }));
    expect(
      await screen.findByText("Structured ticket triage from intake to resolution."),
    ).toBeInTheDocument();
    expect(screen.getByText("34 total tickets")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Tenant Portal & Audit" }));
    expect(
      await screen.findByText("Invite-only onboarding paired with full admin accountability."),
    ).toBeInTheDocument();
    expect(screen.getByText("INVITATION.ISSUED")).toBeInTheDocument();
  });

  it("adapts the primary workspace link for signed-in staff and tenants", () => {
    const adminView = renderWithProviders(<OverviewPage />, {
      auth: authState("Admin"),
      route: "/overview",
    });
    expect(screen.getAllByRole("link", { name: "Open Dashboard" })[0]).toHaveAttribute("href", "/");
    adminView.unmount();

    renderWithProviders(<OverviewPage />, {
      auth: authState("Tenant"),
      route: "/overview",
    });
    expect(screen.getAllByRole("link", { name: "Open My Portal" })[0]).toHaveAttribute(
      "href",
      "/tenant",
    );
  });
});
