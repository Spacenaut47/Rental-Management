export const avatarStyles = [
  { value: "geometric", label: "Geometric" },
  { value: "glass", label: "Glass" },
  { value: "initials", label: "Initials" },
] as const;

export type AvatarStyle = (typeof avatarStyles)[number]["value"];

export type AvatarPalette = {
  from: string;
  to: string;
  accent: string;
};

export const AVATAR_STYLE_STORAGE_KEY = "rm_avatar_style";
export const AVATAR_STYLE_CHANGE_EVENT = "rm:avatar-style-change";

// Warm editorial palettes chosen so white fallback initials stay AA-readable.
const PALETTES: readonly AvatarPalette[] = [
  { from: "#9a4a28", to: "#6f2f17", accent: "#fbd9c4" },
  { from: "#3f5a35", to: "#273a20", accent: "#d9e8ce" },
  { from: "#7a5314", to: "#51350a", accent: "#f6e2b3" },
  { from: "#6b2f4c", to: "#431a2e", accent: "#f5d0e0" },
  { from: "#274d5e", to: "#15303c", accent: "#cde7f0" },
  { from: "#6e3b20", to: "#452312", accent: "#f2d3bc" },
  { from: "#473a73", to: "#2a2147", accent: "#ddd6fe" },
  { from: "#8a3a30", to: "#5c211b", accent: "#fbd5cf" },
];

const AVATAR_SIZE = 96;

function normalizeSeed(seed: string): string {
  const normalized = seed.trim().toLowerCase();
  return normalized || "anonymous";
}

function hashSeed(seed: string): number {
  const value = normalizeSeed(seed);
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let result = Math.imul(state ^ (state >>> 15), 1 | state);
    result = (result + Math.imul(result ^ (result >>> 7), 61 | result)) ^ result;
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

export function isAvatarStyle(value: unknown): value is AvatarStyle {
  return avatarStyles.some((style) => style.value === value);
}

export function loadAvatarStyle(): AvatarStyle {
  try {
    const stored = localStorage.getItem(AVATAR_STYLE_STORAGE_KEY);
    return isAvatarStyle(stored) ? stored : "geometric";
  } catch {
    return "geometric";
  }
}

export function saveAvatarStyle(style: AvatarStyle): void {
  try {
    localStorage.setItem(AVATAR_STYLE_STORAGE_KEY, style);
  } catch {
    // Ignore storage quota/privacy-mode errors; the style still applies for the session.
  }
}

export function setAvatarStylePreference(style: AvatarStyle): void {
  saveAvatarStyle(style);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<AvatarStyle>(AVATAR_STYLE_CHANGE_EVENT, { detail: style }),
    );
  }
}

export function getAvatarPalette(seed: string): AvatarPalette {
  const index = hashSeed(seed) % PALETTES.length;
  return PALETTES[index] ?? PALETTES[0]!;
}

export function getInitials(name: string): string {
  const input = name.trim();
  if (!input) return "?";
  const atIndex = input.indexOf("@");
  const withoutDomain = atIndex > 0 ? input.slice(0, atIndex) : input;
  const tokens = withoutDomain
    .split(/[\s._-]+/u)
    .map((token) =>
      Array.from(token)
        .filter((character) => /[\p{L}\p{N}]/u.test(character))
        .join(""),
    )
    .filter((token) => token.length > 0);

  if (tokens.length === 0) return "?";

  const first = Array.from(tokens[0]!)[0] ?? "";
  const last = tokens.length > 1 ? (Array.from(tokens[tokens.length - 1]!)[0] ?? "") : "";
  return `${first}${last}`.toUpperCase();
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function geometricShapes(seed: number, palette: AvatarPalette): string {
  const random = mulberry32(seed);
  const shapes: string[] = [];

  for (let index = 0; index < 5; index += 1) {
    const x = round(random() * 96);
    const y = round(random() * 96);
    const rotation = Math.round(random() * 360);
    const fill = index % 2 === 0 ? palette.accent : "#ffffff";
    const opacity = round(0.18 + random() * 0.28);

    if (index % 3 === 0) {
      const radius = round(10 + random() * 18);
      shapes.push(
        `<circle cx="${x}" cy="${y}" r="${radius}" fill="${fill}" fill-opacity="${opacity}"/>`,
      );
    } else if (index % 3 === 1) {
      const width = round(18 + random() * 34);
      const height = round(12 + random() * 26);
      shapes.push(
        `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="4" fill="${fill}" fill-opacity="${opacity}" transform="rotate(${rotation} ${x} ${y})"/>`,
      );
    } else {
      const size = round(18 + random() * 24);
      const points = `${x},${y} ${round(x + size)},${round(y + size * 0.3)} ${round(x + size * 0.3)},${round(y + size)}`;
      shapes.push(
        `<polygon points="${points}" fill="${fill}" fill-opacity="${opacity}" transform="rotate(${rotation} ${x} ${y})"/>`,
      );
    }
  }

  return shapes.join("");
}

function glassShapes(seed: number): string {
  const random = mulberry32(seed);
  const circles = [0, 1, 2]
    .map((index) => {
      const cx = round(18 + random() * 60);
      const cy = round(18 + random() * 60);
      const radius = round(22 + random() * 22);
      const gradient = index % 2 === 0 ? "glass-accent" : "glass-light";
      return `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="url(#${gradient})"/>`;
    })
    .join("");
  const shineY = round(8 + random() * 18);
  return `${circles}<rect x="0" y="${shineY}" width="${AVATAR_SIZE}" height="22" fill="url(#glass-shine)" transform="rotate(-18 ${AVATAR_SIZE / 2} ${shineY})"/>`;
}

export function createAvatarSvg(seed: string, style: AvatarStyle = "geometric"): string {
  const hash = hashSeed(seed);
  const palette = getAvatarPalette(seed);
  const shapes =
    style === "geometric"
      ? geometricShapes(hash, palette)
      : style === "glass"
        ? glassShapes(hash)
        : "";

  const glassDefs =
    style === "glass"
      ? `<radialGradient id="glass-accent" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${palette.accent}" stop-opacity="0.8"/><stop offset="1" stop-color="${palette.accent}" stop-opacity="0"/></radialGradient><radialGradient id="glass-light" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffffff" stop-opacity="0.45"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient><linearGradient id="glass-shine" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.22"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>`
      : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${AVATAR_SIZE}" height="${AVATAR_SIZE}" viewBox="0 0 ${AVATAR_SIZE} ${AVATAR_SIZE}"><defs><linearGradient id="avatar-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${palette.from}"/><stop offset="1" stop-color="${palette.to}"/></linearGradient>${glassDefs}</defs><rect width="${AVATAR_SIZE}" height="${AVATAR_SIZE}" fill="url(#avatar-bg)"/>${shapes}</svg>`;
}

export function createAvatarDataUri(seed: string, style: AvatarStyle = "geometric"): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(createAvatarSvg(seed, style))}`;
}
