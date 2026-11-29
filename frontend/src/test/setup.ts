import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

vi.stubEnv("VITE_API_BASE", "http://localhost/api");

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});
