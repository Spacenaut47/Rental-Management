/// <reference types="node" />
import { expect, vi } from "vitest";
import { File as NodeFile } from "node:buffer";
import userEvent from "@testing-library/user-event";
import { screen, waitFor } from "@testing-library/react";

type TestUser = ReturnType<typeof userEvent.setup>;

async function dialogClosed() {
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
}

async function selectFilter(user: TestUser, label: string, optionName: string) {
  await user.click(screen.getByRole("combobox", { name: label }));
  await user.click(await screen.findByRole("option", { name: optionName }));
}

function stubObjectUrls() {
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => "blob:test"),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: vi.fn(),
  });
  return vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
}

function requestUrl(input: RequestInfo | URL) {
  return typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
}

const pngPhoto = (name = "photo.png") =>
  new NodeFile([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], name, {
    type: "image/png",
  }) as unknown as File;

const property = {
  id: 1,
  name: "Alpha Property",
  addressLine1: "1 Main Street",
  city: "Springfield",
  state: "IL",
  zip: "62701",
  country: "USA",
  createdAt: "2026-01-01T00:00:00Z",
};
const tenant = {
  id: 1,
  firstName: "Ada",
  lastName: "Lovelace",
  email: "ada@test.local",
  phone: "555-0100",
  createdAt: "2026-01-01T00:00:00Z",
};
const unit = {
  id: 1,
  propertyId: property.id,
  unitNumber: "2A",
  bedrooms: 2,
  bathrooms: 1,
  rent: 1250,
  sizeSqFt: 800,
  isOccupied: false,
};
const lease = {
  id: 1,
  unitId: unit.id,
  tenantId: tenant.id,
  startDateUtc: "2026-01-01T00:00:00Z",
  endDateUtc: "2026-12-31T00:00:00Z",
  monthlyRent: 1250,
  securityDeposit: 500,
  isActive: true,
  storedIsActive: true,
  createdAtUtc: "2026-01-01T00:00:00Z",
};
const payment = {
  id: 1,
  leaseId: lease.id,
  paidOnUtc: "2026-01-02T00:00:00Z",
  amount: 1250,
  method: 3,
  reference: "REF-1",
  notes: "January",
};
const maintenance = {
  id: 1,
  propertyId: property.id,
  unitId: unit.id,
  title: "Leaking tap",
  description: "Kitchen tap drips",
  priority: 3,
  status: 1,
  createdAtUtc: "2026-01-03T00:00:00Z",
};

export {
  stubObjectUrls,
  dialogClosed,
  requestUrl,
  pngPhoto,
  property,
  tenant,
  unit,
  lease,
  payment,
  maintenance,
  selectFilter,
};
