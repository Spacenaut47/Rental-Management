import { describe, expect, it } from "vitest";
import { adminLinks, navigationFor, workspaceLinks } from "./navigation";

describe("navigation", () => {
  it("keeps admin links separate from workspace links", () => {
    expect(adminLinks.map((item) => item.label)).toEqual(["Audit"]);
    expect(workspaceLinks.map((item) => item.label)).not.toContain("Audit");
  });

  it("shows audit only to admins", () => {
    expect(navigationFor("Admin").map((item) => item.label)).toContain("Audit");
    expect(navigationFor("Manager").map((item) => item.label)).not.toContain("Audit");
    expect(navigationFor(undefined).some((item) => item.adminOnly)).toBe(false);
  });
});
