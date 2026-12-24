import { expect, test } from "@playwright/test";
import {
  apiLogin,
  createLease,
  createProperty,
  createTenant,
  createUnit,
  uiLogin,
  unique,
} from "./helpers";

test.describe("Lease 360° hub & contextual quick-create", () => {
  test("displays lease code, term progressbar, ledger, and records payment or charge", async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id, unique("U"));
    const tenant = await createTenant(request, token);
    const lease = await createLease(request, token, unit.id, tenant.id);

    await uiLogin(page);
    await page.goto(`/leases/${lease.id}`);

    const code = `LSE-${String(lease.id).padStart(3, "0")}`;
    await expect(page.getByRole("heading", { name: `Lease ${code}` })).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "Lease term progress" })).toBeVisible();
    await expect(page.getByRole("table", { name: "Lease ledger" })).toBeVisible();

    await page.getByRole("button", { name: "Record Payment" }).click();
    const paymentDialog = page.getByRole("dialog", { name: "Record payment" });
    await expect(paymentDialog).toBeVisible();
    await paymentDialog.getByRole("button", { name: "Save Payment" }).click();
    await expect(paymentDialog).toHaveCount(0);

    const ledger = page.getByRole("table", { name: "Lease ledger" });
    await expect(ledger.getByText(/PAY-/)).toBeVisible();

    await page.getByRole("button", { name: "Add Charge" }).click();
    const chargeDialog = page.getByRole("dialog", { name: "Issue charge" });
    await expect(chargeDialog).toBeVisible();
    await expect(chargeDialog.getByText(new RegExp(code))).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(chargeDialog).toHaveCount(0);
  });

  test("pre-fills unit when opening New Lease from a property hub", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id, unique("Vac"));

    await uiLogin(page);
    await page.goto(`/properties/${property.id}`);

    await page.getByRole("button", { name: `New lease for unit ${unit.unitNumber}` }).click();
    const dialog = page.getByRole("dialog", { name: "New Lease" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Unit")).toHaveValue(String(unit.id));
  });
});
