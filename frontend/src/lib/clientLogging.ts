import { API_BASE } from "./constants";

type ClientLogLevel = "trace" | "debug" | "log" | "info" | "warn" | "error";
type ClientLogEntry = {
  level: ClientLogLevel;
  message: string;
  timestampUtc: string;
};

const MAX_MESSAGE_LENGTH = 3000;
const MAX_QUEUE_LENGTH = 100;
const MAX_BATCH_SIZE = 10;
const FLUSH_INTERVAL_MS = 5000;
const CLIENT_LOGS_URL = `${API_BASE.replace(/\/+$/, "")}/client-logs`;
const SECRET_KEY_PATTERN =
  /password|passwd|access[_-]?token|refresh[_-]?token|token|secret|api[_-]?key|private[_-]?key|authorization|cookie|credential/i;

const redactText = (text: string): string =>
  text
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/-]+=*/gi, "$1 [REDACTED]")
    .replace(
      /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
      "[REDACTED_TOKEN]",
    )
    .replace(
      /["']?(password|passwd|access[_-]?token|refresh[_-]?token|token|secret|api[_-]?key|private[_-]?key|authorization|cookie|credential)\b["']?(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&]+)/gi,
      "$1$2[REDACTED]",
    )
    .replace(
      /([?&](?:password|passwd|access[_-]?token|refresh[_-]?token|token|secret|api[_-]?key|private[_-]?key|authorization|cookie|credential)=)[^&\s#]+/gi,
      "$1[REDACTED]",
    );

function serializeArgument(value: unknown, seen = new WeakSet<object>(), depth = 0): string {
  if (typeof value === "string") return redactText(value);
  if (value === null || typeof value !== "object") return String(value);

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "Invalid Date" : value.toISOString();
  }

  if (value instanceof Error) {
    return redactText([value.name, value.message, value.stack].filter(Boolean).join(": "));
  }

  if (seen.has(value)) return "[Circular]";
  if (depth >= 3) return "[Object]";
  seen.add(value);

  try {
    if (Array.isArray(value)) {
      return JSON.stringify(
        value.slice(0, 20).map((item) => serializeArgument(item, seen, depth + 1)),
      );
    }

    const record = value as Record<string, unknown>;
    const serialized: Record<string, string> = {};
    for (const key of Object.keys(record).slice(0, 20)) {
      if (SECRET_KEY_PATTERN.test(key)) {
        serialized[key] = "[REDACTED]";
        continue;
      }

      try {
        serialized[key] = serializeArgument(record[key], seen, depth + 1);
      } catch {
        serialized[key] = "[Unserializable]";
      }
    }
    return JSON.stringify(serialized);
  } catch {
    return "[Unserializable]";
  }
}

function formatArguments(args: unknown[]): string {
  try {
    const message = args.length
      ? args.map((argument) => serializeArgument(argument)).join(" ")
      : "[no arguments]";
    return redactText(message).slice(0, MAX_MESSAGE_LENGTH);
  } catch {
    return "[Unable to serialize console arguments]";
  }
}

let activeUninstall: (() => void) | null = null;

export function installClientLogForwarder(): () => void {
  // Installing twice would double-wrap console.* and send every entry twice.
  if (activeUninstall) return activeUninstall;

  const originalConsole = {
    debug: console.debug,
    log: console.log,
    info: console.info,
    warn: console.warn,
    error: console.error,
    trace: console.trace,
  };
  const originalFetch = window.fetch.bind(window);
  const queue: ClientLogEntry[] = [];
  let sending = false;
  let lastTransportWarning = 0;

  const enqueue = (level: ClientLogLevel, args: unknown[]) => {
    if (queue.length >= MAX_QUEUE_LENGTH) {
      const now = Date.now();
      if (now - lastTransportWarning >= 60_000) {
        lastTransportWarning = now;
        originalConsole.warn.call(
          console,
          "Frontend log buffer is full; new entries are being dropped.",
        );
      }
      return;
    }

    queue.push({
      level,
      message: formatArguments(args),
      timestampUtc: new Date().toISOString(),
    });

    if (queue.length >= MAX_BATCH_SIZE) void flush();
  };

  const flush = async (keepalive = false) => {
    if (sending || queue.length === 0) return;
    sending = true;
    const entries = queue.splice(0, MAX_BATCH_SIZE);
    let succeeded = false;

    try {
      const response = await originalFetch(CLIENT_LOGS_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "omit",
        keepalive,
        body: JSON.stringify({ entries }),
      });
      if (response.status >= 400 && response.status < 500) {
        // The server rejected this batch (bad payload, rate limit, ...). Retrying the
        // same entries can never succeed and would poison the queue, so drop them.
        originalConsole.warn.call(
          console,
          `Frontend logs were rejected by the server (HTTP ${response.status}) and dropped.`,
        );
        lastTransportWarning = 0;
        succeeded = true;
        return;
      }
      if (!response.ok) throw new Error(`Log endpoint returned HTTP ${response.status}.`);
      lastTransportWarning = 0;
      succeeded = true;
    } catch (error) {
      queue.unshift(...entries);
      if (queue.length > MAX_QUEUE_LENGTH) {
        queue.splice(MAX_QUEUE_LENGTH);
      }

      const now = Date.now();
      if (now - lastTransportWarning >= 60_000) {
        lastTransportWarning = now;
        originalConsole.warn.call(console, "Frontend logs could not be forwarded.", error);
      }
    } finally {
      sending = false;
      if (succeeded && queue.length >= MAX_BATCH_SIZE) void flush();
    }
  };

  console.debug = (...args) => {
    originalConsole.debug.apply(console, args);
    enqueue("debug", args);
  };
  console.log = (...args) => {
    originalConsole.log.apply(console, args);
    enqueue("log", args);
  };
  console.info = (...args) => {
    originalConsole.info.apply(console, args);
    enqueue("info", args);
  };
  console.warn = (...args) => {
    originalConsole.warn.apply(console, args);
    enqueue("warn", args);
  };
  console.error = (...args) => {
    originalConsole.error.apply(console, args);
    enqueue("error", args);
  };
  console.trace = (...args) => {
    originalConsole.trace.apply(console, args);
    enqueue("trace", args.length ? args : [new Error().stack ?? "Trace"]);
  };

  const onError = (event: ErrorEvent) => {
    enqueue("error", [event.message, event.error ?? "", event.filename, event.lineno, event.colno]);
  };
  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    enqueue("error", ["Unhandled promise rejection:", event.reason]);
  };
  const onPageHide = () => void flush(true);
  const intervalId = window.setInterval(() => void flush(), FLUSH_INTERVAL_MS);

  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onUnhandledRejection);
  window.addEventListener("pagehide", onPageHide);

  const uninstall = () => {
    if (activeUninstall !== uninstall) return;
    activeUninstall = null;
    window.clearInterval(intervalId);
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onUnhandledRejection);
    window.removeEventListener("pagehide", onPageHide);
    console.debug = originalConsole.debug;
    console.log = originalConsole.log;
    console.info = originalConsole.info;
    console.warn = originalConsole.warn;
    console.error = originalConsole.error;
    console.trace = originalConsole.trace;
  };
  activeUninstall = uninstall;
  return uninstall;
}
