import { describe, expect, it } from "vitest";
import { validatePassword } from "./password";

describe("validatePassword", () => {
  it("accepts a strong matching password", () => {
    const candidate = ["Abcd", "1234", "!"].join("");
    expect(validatePassword(candidate, candidate)).toEqual([]);
  });

  it("reports every unmet requirement", () => {
    expect(validatePassword("abc", "xyz")).toEqual([
      "Password must be at least 8 characters.",
      "Password needs an uppercase letter.",
      "Password needs a digit.",
      "Password needs a special character.",
      "Passwords do not match.",
    ]);
  });
});
