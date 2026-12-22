import { describe, expect, it } from "vitest";
import {
  adminLinks,
  managerLinks,
  navigationFor,
  navigationSectionsFor,
  tenantLinks,
  workspaceLinks,
} from "./navigation";

describe("navigation", () => {
  it("keeps privileged links separate from workspace links", () => {
    expect(adminLinks.map((item) => item.label)).toEqual(["Audit"]);
    expect(managerLinks.map((item) => item.label)).toEqual(["Invitations"]);
    expect(workspaceLinks.map((item) => item.label)).not.toContain("Audit");
    expect(workspaceLinks.map((item) => item.label)).not.toContain("Invitations");
  });

  it("shows audit only to admins", () => {
    expect(navigationFor("Admin").map((item) => item.label)).toContain("Audit");
    expect(navigationFor("Manager").map((item) => item.label)).not.toContain("Audit");
    expect(navigationFor(undefined).some((item) => item.adminOnly)).toBe(false);
  });

  it("shows invitations to admins and managers only", () => {
    expect(navigationFor("Admin").map((item) => item.label)).toContain("Invitations");
    expect(navigationFor("Manager").map((item) => item.label)).toContain("Invitations");
    expect(navigationFor("Staff").map((item) => item.label)).not.toContain("Invitations");
    expect(navigationFor("Tenant").map((item) => item.label)).not.toContain("Invitations");
  });

  it("shows only tenant portal destinations to tenants", () => {
    const links = navigationFor("Tenant");
    expect(links).toEqual(tenantLinks);
    expect(links.map((item) => item.to)).toEqual(["/tenant"]);
    expect(links.map((item) => item.label)).not.toContain("Properties");
    expect(links.map((item) => item.label)).not.toContain("Audit");
  });

  it("groups operator navigation by workflow sections", () => {
    const adminSections = navigationSectionsFor("Admin");
    expect(adminSections.map((s) => s.heading)).toEqual([
      "Portfolio",
      "Finance & Legal",
      "Operations",
    ]);
    expect(adminSections[2].items.map((i) => i.label)).toEqual([
      "Maintenance",
      "Invitations",
      "Audit",
    ]);

    const staffSections = navigationSectionsFor("Staff");
    expect(staffSections[2].items.map((i) => i.label)).toEqual(["Maintenance"]);
  });
});
