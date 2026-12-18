import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import AuthShell from "./AuthShell";

describe("AuthShell", () => {
  it("renders an accessible auth panel with editorial context and footer", () => {
    render(
      <AuthShell title="Login" subtitle="Welcome back" footer={<a href="/register">Register</a>}>
        <form>
          <button type="submit">Sign In</button>
        </form>
      </AuthShell>,
    );

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Login" })).toBeInTheDocument();
    expect(screen.getByText("Quiet precision for every property.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Leases, rent collection, maintenance, and tenant access unified in one disciplined workspace.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign In" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Register" })).toHaveAttribute("href", "/register");
  });
});
