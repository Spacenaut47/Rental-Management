import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import ForgotPasswordPage from "./ForgotPasswordPage";
import ResetPasswordPage from "./ResetPasswordPage";
import { stubApi } from "../../test/apiStub";
import { renderWithProviders } from "../../test/utils";

function renderForgot() {
  return renderWithProviders(
    <Routes>
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
    </Routes>,
    { route: "/forgot-password" },
  );
}

function renderReset(route: string) {
  return renderWithProviders(
    <Routes>
      <Route path="/reset-password" element={<ResetPasswordPage />} />
    </Routes>,
    { route },
  );
}

describe("password recovery pages", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("always confirms a reset request without revealing whether the account exists", async () => {
    stubApi({ "/api/auth/forgot-password": { message: "Sent." } });
    const { user } = renderForgot();

    await user.type(screen.getByLabelText("Username or email"), "missing@test.local");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "If an account matches, a password reset link has been sent.",
    );
  });

  it("shows an error when the reset link has no token", () => {
    renderReset("/reset-password");

    expect(screen.getByRole("alert")).toHaveTextContent("missing a token");
    expect(screen.queryByRole("button", { name: "Save new password" })).not.toBeInTheDocument();
  });

  it("validates password confirmation and submits a new password", async () => {
    stubApi({ "/api/auth/reset-password": {} });
    const { user } = renderReset("/reset-password?token=abc123");

    await user.type(screen.getByLabelText("New password"), "NewTenant@12345");
    await user.type(screen.getByLabelText("Confirm new password"), "Mismatch@12345");
    await user.click(screen.getByRole("button", { name: "Save new password" }));

    expect(await screen.findByText("Passwords do not match.")).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Confirm new password"));
    await user.type(screen.getByLabelText("Confirm new password"), "NewTenant@12345");
    await user.click(screen.getByRole("button", { name: "Save new password" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Sign in with your new password.");
  });
});
