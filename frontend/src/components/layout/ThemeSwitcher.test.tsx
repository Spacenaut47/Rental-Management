import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import ThemeSwitcher from "./ThemeSwitcher";
import { renderWithProviders } from "@/test/utils";

describe("ThemeSwitcher", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("dark");
  });

  it("opens appearance menu and switches to dark and light themes", async () => {
    const { user } = renderWithProviders(<ThemeSwitcher />);

    await user.click(screen.getByRole("button", { name: "Toggle theme" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Dark" }));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("rm_theme")).toBe("dark");

    await user.click(screen.getByRole("button", { name: "Toggle theme" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Light" }));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem("rm_theme")).toBe("light");
  });
});
