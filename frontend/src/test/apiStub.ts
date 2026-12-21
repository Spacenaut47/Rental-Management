import { expect, vi } from "vitest";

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

export async function postRequestBody(
  fetchMock: ReturnType<typeof stubApi>,
  index = -1,
): Promise<Record<string, unknown>> {
  const calls = fetchMock.mock.calls.filter(([input, init]) => {
    const method = input instanceof Request ? input.method : init?.method;
    return method?.toUpperCase() === "POST";
  });
  const call = calls.at(index);
  expect(call).toBeDefined();
  const [input, init] = call!;
  if (input instanceof Request) {
    return JSON.parse(await input.clone().text()) as Record<string, unknown>;
  }
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}
