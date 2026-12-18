import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import Sidebar from "./Sidebar";
import { authState, renderWithProviders } from "@/test/utils";

describe("Sidebar", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("toggles collapsed state and persists to localStorage while keeping accessible link names", async () => {
    const { user } = renderWithProviders(<Sidebar />, {
      auth: authState("Admin"),
      route: "/properties",
    });

    const toggle = screen.getByRole("button", { name: "Collapse sidebar" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "Properties" })).toBeInTheDocument();

    await user.click(toggle);

    const expand = screen.getByRole("button", { name: "Expand sidebar" });
    expect(expand).toHaveAttribute("aria-expanded", "false");
    expect(localStorage.getItem("rm_sidebar_collapsed")).toBe("true");
    expect(screen.getByRole("link", { name: "Properties" })).toBeInTheDocument();
  });
});
