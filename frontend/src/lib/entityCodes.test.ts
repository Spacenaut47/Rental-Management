import { describe, expect, it } from "vitest";
import { entityCode, hubHref, parseEntityCode } from "./entityCodes";

describe("entityCodes", () => {
  it("formats codes like the backend", () => {
    expect(entityCode("Property", 12)).toBe("PROP-012");
    expect(entityCode("Lease", 2041)).toBe("LSE-2041");
    expect(entityCode("Tenant", 5)).toBe("TEN-005");
    expect(entityCode("Unit", 130)).toBe("UNT-130");
    expect(entityCode("Payment", 1094)).toBe("PAY-1094");
  });

  it("parses codes case-insensitively with optional dash and zeros", () => {
    expect(parseEntityCode("LSE-2041")).toEqual({ entityType: "Lease", id: 2041 });
    expect(parseEntityCode(" prop-012 ")).toEqual({ entityType: "Property", id: 12 });
    expect(parseEntityCode("ten7")).toEqual({ entityType: "Tenant", id: 7 });
    expect(parseEntityCode("unt-3")).toEqual({ entityType: "Unit", id: 3 });
    expect(parseEntityCode("PAY-9")).toEqual({ entityType: "Payment", id: 9 });
  });

  it("rejects non-codes and zero ids", () => {
    expect(parseEntityCode("hello")).toBeNull();
    expect(parseEntityCode("LSE-")).toBeNull();
    expect(parseEntityCode("LSE-000")).toBeNull();
    expect(parseEntityCode("XYZ-12")).toBeNull();
    expect(parseEntityCode("LSE-99999999999999999999")).toBeNull();
  });

  it("builds hub hrefs", () => {
    expect(hubHref("Property", 1)).toBe("/properties/1");
    expect(hubHref("Tenant", 2)).toBe("/tenants/2");
    expect(hubHref("Lease", 3)).toBe("/leases/3");
    expect(hubHref("Unit", 4)).toBe("/units?edit=4");
    expect(hubHref("Payment", 5)).toBe("/payments?edit=5");
  });
});
