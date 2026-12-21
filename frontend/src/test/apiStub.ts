import { vi } from "vitest";

export function stubApi(fixtures: Record<string, unknown>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    void init;
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const parsed = new URL(raw, "http://localhost");
    const url = parsed.pathname + parsed.search;
    const match = Object.entries(fixtures).find(([prefix]) => url.startsWith(prefix));
    const status = match ? 200 : 404;
    return new Response(JSON.stringify(match?.[1] ?? { message: "Not found" }), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

export const paged = <T>(items: T[]) => ({ items, page: 1, pageSize: 20, total: items.length });
