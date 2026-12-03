import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import RegisterPage from "./RegisterPage";
import { renderWithProviders } from "../../test/utils";

function renderPage() {
  return renderWithProviders(
    <Routes>
      <Route path="/register" element={<RegisterPage />} />
    </Routes>,
    { route: "/register" },
  );
}

describe("RegisterPage", () => {
  it("explains that public registration is disabled", () => {
    renderPage();

    expect(
      screen.getByRole("heading", { name: "Registration is by invitation" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/public registration is disabled/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "I have an invitation link" })).toHaveAttribute(
      "href",
      "/accept-invitation",
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
