import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import AppBreadcrumbs from "./AppBreadcrumbs";
import { authState, renderWithProviders } from "@/test/utils";

describe("AppBreadcrumbs", () => {
  it("hides on the dashboard root route", () => {
    const { container } = renderWithProviders(<AppBreadcrumbs />, {
      auth: authState("Admin"),
      route: "/",
    });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders dashboard link and current section on /properties", () => {
    renderWithProviders(<AppBreadcrumbs />, {
      auth: authState("Admin"),
      route: "/properties",
    });

    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/");
    expect(screen.getByText("Properties")).toHaveAttribute("aria-current", "page");
  });

  it("hides on property, tenant, and lease detail routes that render their own breadcrumb", () => {
    const property = renderWithProviders(<AppBreadcrumbs />, {
      auth: authState("Admin"),
      route: "/properties/1",
    });
    expect(property.container).toBeEmptyDOMElement();
    property.unmount();

    const tenant = renderWithProviders(<AppBreadcrumbs />, {
      auth: authState("Admin"),
      route: "/tenants/1",
    });
    expect(tenant.container).toBeEmptyDOMElement();
    tenant.unmount();

    const lease = renderWithProviders(<AppBreadcrumbs />, {
      auth: authState("Admin"),
      route: "/leases/1",
    });
    expect(lease.container).toBeEmptyDOMElement();
  });

  it("renders Admin parent segment on /admin/audit", () => {
    renderWithProviders(<AppBreadcrumbs />, {
      auth: authState("Admin"),
      route: "/admin/audit",
    });

    expect(screen.getByText("Admin")).toBeInTheDocument();
    expect(screen.getByText("Audit")).toHaveAttribute("aria-current", "page");
  });
});
