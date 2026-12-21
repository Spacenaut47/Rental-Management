import { afterEach, describe, expect, it, vi } from "vitest";
import { formatUtcDate } from "./dates";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("formatUtcDate", () => {
  it("treats naive ISO timestamps as UTC", () => {
    expect(formatUtcDate("2026-12-19T00:00:00")).toBe("Dec 19, 2026");
    expect(formatUtcDate("2026-12-19T00:00:00.1234567")).toBe("Dec 19, 2026");
    expect(formatUtcDate("2026-12-19T23:59")).toBe("Dec 19, 2026");
  });

  it("normalizes naive timestamps in UTC+ timezones", () => {
    vi.stubEnv("TZ", "Asia/Kolkata");
    expect(formatUtcDate("2026-12-19T00:00:00")).toBe("Dec 19, 2026");
  });

  it("preserves explicit timezone offsets", () => {
    expect(formatUtcDate("2026-12-19T00:00:00Z")).toBe("Dec 19, 2026");
    expect(formatUtcDate("2026-12-19T05:30:00+05:30")).toBe("Dec 19, 2026");
    expect(formatUtcDate("2026-12-18T23:00:00-02:00")).toBe("Dec 19, 2026");
  });

  it("formats date-only values in UTC", () => {
    expect(formatUtcDate("2026-12-19")).toBe("Dec 19, 2026");
  });

  it("returns the fallback for empty or invalid values", () => {
    expect(formatUtcDate(null)).toBe("\u2014");
    expect(formatUtcDate("")).toBe("\u2014");
    expect(formatUtcDate("not-a-date")).toBe("\u2014");
    expect(formatUtcDate("", "Unavailable")).toBe("Unavailable");
    expect(formatUtcDate("not-a-date", "Unavailable")).toBe("Unavailable");
  });
});
