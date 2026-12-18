import { act, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createAvatarDataUri, setAvatarStylePreference } from "@/lib/avatar";
import UserAvatar from "./UserAvatar";

class LoadedImage extends EventTarget {
  complete = true;
  naturalWidth = 96;
  naturalHeight = 96;
  referrerPolicy = "";
  crossOrigin: string | null = null;
  set src(_value: string) {}
}

describe("UserAvatar", () => {
  it("renders accessible-hidden initials and the requested size", () => {
    const { container } = render(
      <UserAvatar name="Ada Lovelace" seed="ada@example.com" size="sm" />,
    );

    const root = container.firstElementChild;
    expect(root).toHaveAttribute("aria-hidden", "true");
    expect(root).toHaveClass("h-6", "w-6");
    expect(screen.getByText("AL")).toBeInTheDocument();
  });

  it("supports medium and large sizes", () => {
    const { container, rerender } = render(<UserAvatar name="Admin" size="md" />);
    expect(container.firstElementChild).toHaveClass("h-9", "w-9");

    rerender(<UserAvatar name="Admin" size="lg" />);
    expect(container.firstElementChild).toHaveClass("h-12", "w-12");
  });

  it("keeps the same fallback colors for the same seed", () => {
    const { container, rerender } = render(
      <UserAvatar name="Ada Lovelace" seed="ada@example.com" />,
    );
    const firstBackground = screen.getByText("AL").style.backgroundImage;

    rerender(<UserAvatar name="Ada Lovelace" seed="ada@example.com" />);
    expect(screen.getByText("AL").style.backgroundImage).toBe(firstBackground);

    rerender(<UserAvatar name="Ada Lovelace" seed="tenant@test.local" />);
    expect(screen.getByText("AL").style.backgroundImage).not.toBe(firstBackground);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });

  it("loads the generated local SVG image for geometric styles", async () => {
    vi.stubGlobal("Image", LoadedImage);

    try {
      const { container } = render(
        <UserAvatar name="Ada Lovelace" seed="ada@example.com" style="geometric" />,
      );

      await waitFor(() => expect(container.querySelector("img")).not.toBeNull());
      const image = container.querySelector("img");
      expect(image).toHaveAttribute("src", createAvatarDataUri("ada@example.com", "geometric"));
      expect(image).toHaveAttribute("alt", "");
      expect(image).toHaveAttribute("aria-hidden", "true");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("renders initials without an image for the persisted initials style", () => {
    localStorage.setItem("rm_avatar_style", "initials");
    const { container } = render(<UserAvatar name="Ada Lovelace" seed="ada@example.com" />);

    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("AL")).toBeInTheDocument();
  });

  it("falls back to the name for empty or whitespace-only seeds", () => {
    const { container, rerender } = render(<UserAvatar name="Ada Lovelace" />);
    const nameBackground = screen.getByText("AL").style.backgroundImage;

    rerender(<UserAvatar name="Ada Lovelace" seed="" />);
    expect(screen.getByText("AL").style.backgroundImage).toBe(nameBackground);

    rerender(<UserAvatar name="Ada Lovelace" seed="   " />);
    expect(screen.getByText("AL").style.backgroundImage).toBe(nameBackground);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });

  it("updates mounted avatars when the style preference changes", async () => {
    vi.stubGlobal("Image", LoadedImage);
    localStorage.setItem("rm_avatar_style", "initials");

    try {
      const { container } = render(<UserAvatar name="Ada Lovelace" seed="ada@example.com" />);
      expect(container.querySelector("img")).toBeNull();

      act(() => {
        setAvatarStylePreference("geometric");
      });

      await waitFor(() => expect(container.querySelector("img")).not.toBeNull());
      expect(localStorage.getItem("rm_avatar_style")).toBe("geometric");
      expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("switches from geometric back to initials and shows the fallback again", async () => {
    vi.stubGlobal("Image", LoadedImage);

    try {
      const { container } = render(<UserAvatar name="Ada Lovelace" seed="ada@example.com" />);
      await waitFor(() => expect(container.querySelector("img")).not.toBeNull());

      act(() => {
        setAvatarStylePreference("initials");
      });

      expect(container.querySelector("img")).toBeNull();
      expect(screen.getByText("AL")).toBeInTheDocument();
      expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
