import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import AcceptInvitationPage from "./AcceptInvitationPage";
import { stubApi } from "../../test/apiStub";
import { renderWithProviders } from "../../test/utils";

function renderPage(route: string) {
  return renderWithProviders(
    <Routes>
      <Route path="/accept-invitation" element={<AcceptInvitationPage />} />
      <Route path="/tenant" element={<h1>Tenant home</h1>} />
    </Routes>,
    { route },
  );
}

const invitation = {
  firstName: "Test",
  lastName: "Tenant",
  email: "tenant@test.local",
  expiresAtUtc: "2027-01-01T00:00:00Z",
};

describe("AcceptInvitationPage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("prompts for a link when the token is missing", () => {
    renderPage("/accept-invitation");

    expect(screen.getByRole("alert")).toHaveTextContent("missing a token");
  });

  it("shows an error when the invitation cannot be validated", async () => {
    stubApi({});
    renderPage("/accept-invitation?token=expired");

    expect(await screen.findByRole("alert")).toHaveTextContent("Not found");
  });

  it("creates the account, persists credentials, and redirects", async () => {
    const fetchMock = stubApi({
      "/api/tenant-invitations/validate": invitation,
      "/api/tenant-invitations/accept": {
        accessToken: "tenant-token",
        expiresAtUtc: "2027-01-01T00:00:00Z",
        userId: 9,
        username: "newtenant",
        email: "tenant@test.local",
        role: 4,
      },
    });

    const { store, user } = renderPage("/accept-invitation?token=abc123");

    expect(await screen.findByText(/Invitation for Test Tenant/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Username"), "newtenant");
    await user.type(screen.getByLabelText("Password"), "Tenant@12345");
    await user.type(screen.getByLabelText("Confirm password"), "Tenant@12345");
    await user.click(screen.getByRole("button", { name: "Create my account" }));

    expect(await screen.findByRole("heading", { name: "Tenant home" })).toBeInTheDocument();
    expect(store.getState().auth.token).toBe("tenant-token");
    expect(store.getState().auth.user).toEqual({
      userId: 9,
      username: "newtenant",
      email: "tenant@test.local",
      role: "Tenant",
    });

    const acceptCall = fetchMock.mock.calls.find(([input]) => {
      const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      return raw.includes("/api/tenant-invitations/accept");
    });
    expect(acceptCall).toBeDefined();
  });
});
