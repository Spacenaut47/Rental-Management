import { expect, test } from "@playwright/test";
import {
  apiLogin,
  authHeaders,
  confirmDelete,
  createMaintenance,
  createProperty,
  createUnit,
  selectFilter,
  uiLogin,
  unique,
} from "./helpers";

test.describe("Maintenance", () => {
  test("creates a maintenance request in the UI", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const title = unique("Broken heater");

    await uiLogin(page);
    await page.goto("/maintenance");
    await page.getByRole("button", { name: "Add Request" }).click();
    await page.selectOption("#mnt-prop-select", String(property.id));
    await page.fill("#mnt-title", title);
    await page.fill("#mnt-desc", "No heat in the living room.");
    await page.selectOption("#mnt-priority", "4");
    await page.getByRole("button", { name: "Create maintenance request" }).click();
    await expect(page.locator("main tbody tr", { hasText: title })).toBeVisible();
  });

  test("marks a request resolved in the UI", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const requestItem = await createMaintenance(request, token, property.id);

    await uiLogin(page);
    await page.goto("/maintenance");
    const row = page.locator("main tbody tr", { hasText: requestItem.title });
    await row.getByRole("button", { name: `Mark request ${requestItem.id} resolved` }).click();
    await expect(page.locator("main tbody tr", { hasText: requestItem.title })).toContainText(
      "Resolved",
    );
  });

  test("edits a maintenance request from the UI", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const item = await createMaintenance(request, token, property.id);
    const updatedTitle = unique("UpdatedRequest");

    await uiLogin(page);
    await page.goto("/maintenance");
    await page.getByRole("button", { name: `Edit request ${item.id}` }).click();
    await page.locator("#mnt-title").fill(updatedTitle);
    await page.getByRole("button", { name: "Save maintenance request" }).click();

    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("main tbody tr", { hasText: updatedTitle })).toBeVisible();
  });

  test("filters requests by property and unit in the UI", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);
    const requestItem = await createMaintenance(request, token, property.id, unit.id);

    await uiLogin(page);
    await page.goto("/maintenance");
    await selectFilter(page, "Property", `#${property.id} — ${property.name}`);
    await selectFilter(page, "Unit", `#${unit.id} — ${unit.unitNumber}`);
    await expect(page.locator("main tbody tr", { hasText: requestItem.title })).toBeVisible();
  });

  test("deletes a request from the UI after confirmation", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const requestItem = await createMaintenance(request, token, property.id);

    await uiLogin(page);
    await page.goto("/maintenance");
    await page.getByRole("button", { name: `Delete request ${requestItem.id}` }).click();
    await confirmDelete(page);
    await expect(page.locator("main tbody tr", { hasText: requestItem.title })).toHaveCount(0);
  });

  test("performs maintenance CRUD through the API", async ({ request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);
    const requestItem = await createMaintenance(request, token, property.id, unit.id);

    const detail = await request.get(`/api/maintenance/${requestItem.id}`, {
      headers: authHeaders(token),
    });
    expect(detail.status()).toBe(200);
    expect((await detail.json()).title).toBe(requestItem.title);

    const update = await request.put(`/api/maintenance/${requestItem.id}`, {
      headers: authHeaders(token),
      data: {
        title: `${requestItem.title}-updated`,
        description: "Fixed by test",
        priority: 4,
        status: 4,
      },
    });
    expect(update.status(), await update.text()).toBe(200);
    expect((await update.json()).status).toBe(4);

    const filtered = await request.get(`/api/maintenance?unitId=${unit.id}`, {
      headers: authHeaders(token),
    });
    const body = await filtered.json();
    expect(body.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: requestItem.id })]),
    );

    expect(
      (
        await request.delete(`/api/maintenance/${requestItem.id}`, { headers: authHeaders(token) })
      ).status(),
    ).toBe(204);
    expect(
      (
        await request.get(`/api/maintenance/${requestItem.id}`, { headers: authHeaders(token) })
      ).status(),
    ).toBe(404);
  });

  test("rejects invalid maintenance payloads and references", async ({ request }) => {
    const token = await apiLogin(request);
    const invalid = await request.post("/api/maintenance", {
      headers: authHeaders(token),
      data: { propertyId: 1, title: "", priority: 2 },
    });
    expect(invalid.status()).toBe(400);

    const missingProperty = await request.post("/api/maintenance", {
      headers: authHeaders(token),
      data: { propertyId: 999999, title: "Broken", priority: 2 },
    });
    expect(missingProperty.status()).toBe(400);
    expect((await missingProperty.json()).detail).toBe("Property does not exist.");

    const property = await createProperty(request, token);
    const otherProperty = await createProperty(request, token);
    const unit = await createUnit(request, token, otherProperty.id);
    const wrongUnit = await request.post("/api/maintenance", {
      headers: authHeaders(token),
      data: { propertyId: property.id, unitId: unit.id, title: "Broken", priority: 2 },
    });
    expect(wrongUnit.status()).toBe(400);
    expect((await wrongUnit.json()).detail).toContain("does not belong");
  });

  test("rejects invalid maintenance updates", async ({ request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const item = await createMaintenance(request, token, property.id);

    const response = await request.put(`/api/maintenance/${item.id}`, {
      headers: authHeaders(token),
      data: { title: "", priority: 99, status: 99 },
    });
    expect(response.status()).toBe(400);
  });

  test("requires staff access for maintenance", async ({ request }) => {
    expect((await request.get("/api/maintenance")).status()).toBe(401);
    expect((await request.post("/api/maintenance", { data: {} })).status()).toBe(401);
  });

  test("renders human-readable priority and status labels", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const prefix = unique("LabelTest");
    const cases = [
      { priority: 1, label: "Low" },
      { priority: 2, label: "Medium" },
      { priority: 3, label: "High" },
      { priority: 4, label: "Urgent" },
    ];
    const created: Array<{ title: string; label: string }> = [];
    for (const entry of cases) {
      const title = `${prefix}-${entry.label}`;
      const response = await request.post("/api/maintenance", {
        headers: authHeaders(token),
        data: {
          propertyId: property.id,
          title,
          description: "Label test",
          priority: entry.priority,
        },
      });
      expect(response.status(), await response.text()).toBe(201);
      created.push({ title, label: entry.label });
    }

    await uiLogin(page);
    await page.goto("/maintenance");
    await page.getByRole("searchbox", { name: "Search" }).fill(prefix);

    const rows = page.locator("main tbody tr");
    for (const item of created) {
      const row = rows.filter({ hasText: item.title });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(item.label);
      await expect(row).toContainText("Open");
    }
    await expect(page.locator("main").getByText(/Priority \d|Status \d/)).toHaveCount(0);
  });

  test("edits a request to Closed status", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const item = await createMaintenance(request, token, property.id);

    await uiLogin(page);
    await page.goto("/maintenance");
    await page.getByRole("button", { name: `Edit request ${item.id}` }).click();
    await page.locator("#mnt-status").selectOption("5");
    await page.getByRole("button", { name: "Save maintenance request" }).click();

    const row = page.locator("main tbody tr", { hasText: item.title });
    await expect(row).toContainText("Closed");
  });

  test("keeps the selected sort when only the search filter changes", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const title = unique("SortFilter");
    const item = await createMaintenance(request, token, property.id, undefined, title);

    await uiLogin(page);
    await page.goto("/maintenance");
    await page.getByRole("button", { name: "Priority" }).click();
    await page.getByRole("searchbox", { name: "Search" }).fill(item.title);

    await expect(page).toHaveURL(/sortBy=priority/);
    await expect(page).toHaveURL(/sortDir=asc/);
    expect(page.url()).toContain("sortBy=priority");
    expect(page.url()).toContain("sortDir=asc");

    await page
      .getByRole("searchbox", { name: "Search" })
      .fill(item.title.split("-").slice(1).join("-"));

    await expect(page).toHaveURL(/sortBy=priority/);
    await expect(page).toHaveURL(/sortDir=asc/);
    expect(page.url()).toContain("sortBy=priority");
    expect(page.url()).toContain("sortDir=asc");
    await expect(page.locator("main tbody tr", { hasText: item.title })).toBeVisible();
  });

  test("persists list/board view toggle and moves cards across kanban columns", async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const item = await createMaintenance(
      request,
      token,
      property.id,
      undefined,
      unique("KanbanCard"),
    );

    await uiLogin(page);
    await page.goto("/maintenance");

    await page.getByRole("radio", { name: "Board" }).click();
    expect(await page.evaluate(() => window.localStorage.getItem("rm_maintenance_view"))).toBe(
      "board",
    );

    await page.reload();
    await expect(page.getByRole("radio", { name: "Board" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    await page.getByRole("searchbox", { name: "Search" }).fill(item.title);
    await expect(page).toHaveURL(/search=/);

    const card = page
      .locator("article, [data-testid='kanban-card'], div", { hasText: item.title })
      .first();
    await expect(card).toBeVisible();

    const moveButton = page.getByRole("button", {
      name: `Move to another status for request ${item.id}`,
    });
    await expect(moveButton).toBeVisible();
    await moveButton.click();
    await page.getByRole("menuitem", { name: "Move to In progress" }).click();
    await expect(
      page.locator('[aria-label="In progress column"]', { hasText: item.title }),
    ).toBeVisible();

    await page.getByRole("radio", { name: "List" }).click();
    expect(await page.evaluate(() => window.localStorage.getItem("rm_maintenance_view"))).toBe(
      "list",
    );
  });

  test("uploads, previews, and deletes photo attachments in editor and shows read-only in board details", async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const item = await createMaintenance(
      request,
      token,
      property.id,
      undefined,
      unique("PhotoTicket"),
    );

    await uiLogin(page);
    await page.goto("/maintenance");
    await page.getByRole("searchbox", { name: "Search" }).fill(item.title);
    await expect(page).toHaveURL(/search=/);

    await page
      .locator("main tbody tr", { hasText: item.title })
      .getByRole("button", { name: `Edit request ${item.id}` })
      .click();

    const pngBytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    );
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: "leak.png",
      mimeType: "image/png",
      buffer: pngBytes,
    });
    await expect(page.getByText("leak.png")).toBeVisible();

    await page.getByRole("button", { name: "View photo leak.png" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.keyboard.press("Escape");

    await page.getByRole("radio", { name: "Board" }).click();
    await page.getByRole("button", { name: `Inspect request ${item.id}: ${item.title}` }).click();
    const detailsSheet = page.getByRole("dialog");
    await expect(detailsSheet).toBeVisible();
    await expect(detailsSheet.getByText("leak.png")).toBeVisible();
    await expect(detailsSheet.locator('input[type="file"]')).toHaveCount(0);
    await page.keyboard.press("Escape");

    await page.getByRole("radio", { name: "List" }).click();
    await page
      .locator("main tbody tr", { hasText: item.title })
      .getByRole("button", { name: `Edit request ${item.id}` })
      .click();
    await page.getByRole("button", { name: "Delete photo leak.png" }).click();
    await expect(page.getByText("leak.png")).toHaveCount(0);
  });
});
