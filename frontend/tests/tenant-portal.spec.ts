import { expect, test } from "@playwright/test";
import {
  apiLogin,
  createLease,
  createProperty,
  createTenantInvitation,
  createUnit,
  uiLogin,
} from "./helpers";

test.describe("Tenant portal", () => {
  test("shows the linked lease and accepts a maintenance request", async ({ page, request }) => {
    const adminToken = await apiLogin(request);
    const property = await createProperty(request, adminToken);
    const unit = await createUnit(request, adminToken, property.id);
    const signup = await createTenantInvitation(request);
    await createLease(request, adminToken, unit.id, signup.tenant.id);

    const accepted = await request.post("/api/tenant-invitations/accept", {
      data: {
        token: signup.invitation.token,
        username: signup.username,
        password: signup.password,
      },
    });
    expect(accepted.status(), await accepted.text()).toBe(200);

    await uiLogin(
      page,
      { usernameOrEmail: signup.username, password: signup.password },
      "My tenant portal",
    );

    await expect(
      page.getByRole("heading", { name: new RegExp(`${property.name}.*${unit.unitNumber}`) }),
    ).toBeVisible();
    await expect(page.getByText("Rent balance")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Payment history" })).toBeVisible();

    await page.getByLabel("Title").fill("Leaking kitchen tap");
    await page.getByLabel("Description").fill("The kitchen tap drips constantly.");
    await page.getByRole("button", { name: "Submit request" }).click();

    await expect(page.getByText("Maintenance request submitted.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Leaking kitchen tap" })).toBeVisible();
  });
});
