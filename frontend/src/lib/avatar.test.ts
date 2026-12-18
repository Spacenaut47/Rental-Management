import { describe, expect, it, vi } from "vitest";
import {
  AVATAR_STYLE_CHANGE_EVENT,
  AVATAR_STYLE_STORAGE_KEY,
  avatarStyles,
  createAvatarDataUri,
  createAvatarSvg,
  getAvatarPalette,
  getInitials,
  isAvatarStyle,
  loadAvatarStyle,
  saveAvatarStyle,
  setAvatarStylePreference,
  type AvatarStyle,
} from "./avatar";

describe("avatar generation", () => {
  it("is deterministic for the same seed and differs across seeds", () => {
    expect(createAvatarDataUri("ada@example.com")).toBe(createAvatarDataUri("ada@example.com"));
    expect(createAvatarDataUri(" Ada@Example.com ")).toBe(createAvatarDataUri("ada@example.com"));
    expect(createAvatarDataUri("ada@example.com")).not.toBe(
      createAvatarDataUri("grace@example.com"),
    );
    expect(getAvatarPalette("ada@example.com")).toEqual(getAvatarPalette("ada@example.com"));
    expect(getAvatarPalette("ada@example.com")).not.toEqual(getAvatarPalette("tenant@test.local"));
  });

  it("gives each seed and style a stable palette and markup", () => {
    const geometric = createAvatarSvg("tenant@test.local", "geometric");
    const glass = createAvatarSvg("tenant@test.local", "glass");

    expect(geometric).toBe(createAvatarSvg("tenant@test.local", "geometric"));
    expect(glass).toBe(createAvatarSvg("tenant@test.local", "glass"));
    expect(geometric).not.toBe(glass);
  });

  it.each(avatarStyles.map((style) => style.value))(
    "produces a local SVG data URI for the %s style",
    (style) => {
      const uri = createAvatarDataUri("tenant@test.local", style);

      expect(uri.startsWith("data:image/svg+xml")).toBe(true);
      expect(uri).not.toMatch(/https?:\/\//);
      const encoded = uri.slice(uri.indexOf(",") + 1);
      const decoded = decodeURIComponent(encoded);
      const document = new DOMParser().parseFromString(decoded, "image/svg+xml");

      expect(document.querySelector("parsererror")).toBeNull();
      expect(document.documentElement.nodeName).toBe("svg");
      expect(document.documentElement.getAttribute("viewBox")).toBe("0 0 96 96");
      expect(document.querySelector("image")).toBeNull();
      expect(decoded).not.toContain("href=");
    },
  );

  it("keeps the initials style image free of decorative shapes", () => {
    const svg = createAvatarSvg("ada@example.com", "initials");
    expect(svg).not.toContain("<circle");
    expect(svg).not.toContain("<polygon");
    expect(svg).not.toContain("<rect x=");
  });
});

describe("getInitials", () => {
  it.each([
    ["Ada Lovelace", "AL"],
    ["  grace   brewster hopper ", "GH"],
    ["admin", "A"],
    ["Élodie Durand", "ÉD"],
    ["Jean-Luc Picard", "JP"],
    ["john.doe@example.com", "JD"],
    ["tenant@test.local", "T"],
    ["123 Main", "1M"],
    ["", "?"],
    ["   ", "?"],
    ["---", "?"],
  ])("turns %j into %j", (name, expected) => {
    expect(getInitials(name)).toBe(expected);
  });
});

describe("avatar style preference", () => {
  it("defaults to geometric and persists valid styles", () => {
    expect(loadAvatarStyle()).toBe("geometric");

    saveAvatarStyle("glass");
    expect(localStorage.getItem(AVATAR_STYLE_STORAGE_KEY)).toBe("glass");
    expect(loadAvatarStyle()).toBe("glass");

    localStorage.setItem(AVATAR_STYLE_STORAGE_KEY, "unknown");
    expect(loadAvatarStyle()).toBe("geometric");
  });

  it("validates styles and notifies listeners when the style changes", () => {
    expect(isAvatarStyle("geometric")).toBe(true);
    expect(isAvatarStyle("glass")).toBe(true);
    expect(isAvatarStyle("initials")).toBe(true);
    expect(isAvatarStyle("pixel-art")).toBe(false);

    const listener = vi.fn();
    window.addEventListener(AVATAR_STYLE_CHANGE_EVENT, listener);
    try {
      setAvatarStylePreference("initials");
    } finally {
      window.removeEventListener(AVATAR_STYLE_CHANGE_EVENT, listener);
    }

    expect(localStorage.getItem(AVATAR_STYLE_STORAGE_KEY)).toBe("initials");
    expect(listener).toHaveBeenCalledTimes(1);
    expect((listener.mock.calls[0]?.[0] as CustomEvent<AvatarStyle>).detail).toBe("initials");
  });
});
