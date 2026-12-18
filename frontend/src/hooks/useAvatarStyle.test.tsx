import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  AVATAR_STYLE_CHANGE_EVENT,
  AVATAR_STYLE_STORAGE_KEY,
  type AvatarStyle,
} from "@/lib/avatar";
import { useAvatarStyle } from "./useAvatarStyle";

function AvatarStyleProbe() {
  const { avatarStyle, setAvatarStyle } = useAvatarStyle();
  return (
    <div>
      <span data-testid="style">{avatarStyle}</span>
      <button type="button" onClick={() => setAvatarStyle("initials")}>
        Use initials
      </button>
    </div>
  );
}

describe("useAvatarStyle", () => {
  it("updates from the preference action and notifies storage listeners", () => {
    render(<AvatarStyleProbe />);
    expect(screen.getByTestId("style")).toHaveTextContent("geometric");

    act(() => {
      screen.getByRole("button", { name: "Use initials" }).click();
    });
    expect(screen.getByTestId("style")).toHaveTextContent("initials");
    expect(localStorage.getItem(AVATAR_STYLE_STORAGE_KEY)).toBe("initials");
  });

  it("syncs valid cross-tab storage events and ignores unrelated or invalid changes", () => {
    render(<AvatarStyleProbe />);

    act(() => {
      window.dispatchEvent(
        new CustomEvent<AvatarStyle>(AVATAR_STYLE_CHANGE_EVENT, {
          detail: "pixel-art" as AvatarStyle,
        }),
      );
    });
    expect(screen.getByTestId("style")).toHaveTextContent("geometric");

    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "rm_theme",
          newValue: "dark",
        }),
      );
    });
    expect(screen.getByTestId("style")).toHaveTextContent("geometric");

    localStorage.setItem(AVATAR_STYLE_STORAGE_KEY, "glass");
    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: AVATAR_STYLE_STORAGE_KEY,
          newValue: "glass",
        }),
      );
    });
    expect(screen.getByTestId("style")).toHaveTextContent("glass");
  });
});
