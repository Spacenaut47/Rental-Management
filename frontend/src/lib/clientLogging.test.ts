import { afterEach, describe, expect, it, vi } from "vitest";
import { installClientLogForwarder } from "./clientLogging";

describe("installClientLogForwarder", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("forwards console calls in batches while redacting common credentials", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "debug").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    const originalWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "trace").mockImplementation(() => {});
    const requests: Array<{ input: RequestInfo | URL; init?: RequestInit }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ input, init });
      return new Response(null, { status: 202 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const uninstall = installClientLogForwarder();

    try {
      console.debug("debug");
      console.log("log");
      console.info("info");
      console.warn("password='private-value'", {
        accessToken: "secret-token",
        detail: "Bearer abc.def",
      });
      console.error("error");
      console.trace("trace");
      expect(originalWarn).toHaveBeenCalledWith("password='private-value'", {
        accessToken: "secret-token",
        detail: "Bearer abc.def",
      });

      await vi.advanceTimersByTimeAsync(5000);

      expect(fetchMock).toHaveBeenCalledOnce();
      expect(requests[0]?.input).toBe("http://localhost/api/client-logs");
      const request = requests[0]?.init;
      expect(request?.credentials).toBe("omit");
      const body = JSON.parse(String(request?.body)) as {
        entries: Array<{ level: string; message: string }>;
      };
      expect(body.entries.map((entry) => entry.level)).toEqual([
        "debug",
        "log",
        "info",
        "warn",
        "error",
        "trace",
      ]);
      expect(body.entries[3]?.message).toContain("[REDACTED]");
      expect(body.entries[3]?.message).not.toContain("private-value");
      expect(body.entries[3]?.message).not.toContain("secret-token");
      expect(body.entries[3]?.message).not.toContain("abc.def");
    } finally {
      uninstall();
    }
  });

  it("forwards uncaught errors and unhandled promise rejections", async () => {
    vi.useFakeTimers();
    const requests: Array<{ input: RequestInfo | URL; init?: RequestInit }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ input, init });
      return new Response(null, { status: 202 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const uninstall = installClientLogForwarder();

    try {
      window.dispatchEvent(new ErrorEvent("error", { message: "Uncaught failure" }));
      const rejection = new Event("unhandledrejection") as PromiseRejectionEvent;
      Object.defineProperty(rejection, "reason", { value: new Error("Rejected failure") });
      window.dispatchEvent(rejection);

      await vi.advanceTimersByTimeAsync(5000);

      const body = JSON.parse(String(requests[0]?.init?.body)) as {
        entries: Array<{ level: string; message: string }>;
      };
      expect(body.entries).toHaveLength(2);
      expect(body.entries[0]?.level).toBe("error");
      expect(body.entries[0]?.message).toContain("Uncaught failure");
      expect(body.entries[1]?.message).toContain("Unhandled promise rejection");
      expect(body.entries[1]?.message).toContain("Rejected failure");
    } finally {
      uninstall();
    }
  });

  it("does not retry batches the server rejects with a 4xx status", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi.fn(async () => new Response(null, { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);
    const uninstall = installClientLogForwarder();

    try {
      console.info("poison entry");
      await vi.advanceTimersByTimeAsync(5000);
      await vi.advanceTimersByTimeAsync(15000);

      expect(fetchMock).toHaveBeenCalledOnce();
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("HTTP 400"));
    } finally {
      uninstall();
    }
  });

  it("is idempotent when installed more than once", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      void init;
      return new Response(null, { status: 202 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const first = installClientLogForwarder();
    const second = installClientLogForwarder();

    try {
      expect(second).toBe(first);
      console.info("only once");
      await vi.advanceTimersByTimeAsync(5000);

      expect(fetchMock).toHaveBeenCalledOnce();
      const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
        entries: Array<{ message: string }>;
      };
      expect(body.entries.filter((entry) => entry.message === "only once")).toHaveLength(1);
    } finally {
      first();
    }
  });
});
