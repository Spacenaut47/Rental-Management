export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

const THEME_KEY = "rm_theme";
export const THEME_CHANGE_EVENT = "rm:theme-change";

const LIGHT_THEME_COLOR = "#faf9f5";
const DARK_THEME_COLOR = "#141311";

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === "light" || value === "dark" || value === "system";
}

export function loadTheme(): ThemePreference {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    return isThemePreference(raw) ? raw : "system";
  } catch {
    return "system";
  }
}

export function saveTheme(preference: ThemePreference): void {
  try {
    localStorage.setItem(THEME_KEY, preference);
  } catch {
    // Ignore storage quota/privacy-mode errors; theme still applies for the session.
  }
}

export function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "light";
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function resolveTheme(preference: ThemePreference): ResolvedTheme {
  return preference === "system" ? getSystemTheme() : preference;
}

export function applyTheme(preference: ThemePreference): ResolvedTheme {
  const resolved = resolveTheme(preference);
  if (typeof document !== "undefined") {
    document.documentElement.classList.toggle("dark", resolved === "dark");
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) {
      meta.content = resolved === "dark" ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;
    }
  }
  return resolved;
}

export function setThemePreference(preference: ThemePreference): ResolvedTheme {
  saveTheme(preference);
  const resolved = applyTheme(preference);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<ThemePreference>(THEME_CHANGE_EVENT, { detail: preference }),
    );
  }
  return resolved;
}

export function initTheme(): ResolvedTheme {
  return applyTheme(loadTheme());
}
