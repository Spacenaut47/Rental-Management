import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Directory written by the backend's Development-only email sink. Both the
 * Playwright configuration and test helpers resolve the same path so recovery
 * and invitation links can be followed without exposing tokens in logs.
 */
export const emailSinkDirectory =
  process.env.E2E_EMAIL_SINK_DIR ?? path.resolve(process.cwd(), "test-results", "email-sink");

export type CapturedEmail = {
  to: string;
  subject: string;
  body: string;
  sentAtUtc?: string;
};

export async function findCapturedEmails(
  to: string,
  subjectIncludes: string,
): Promise<CapturedEmail[]> {
  let entries: string[];
  try {
    entries = await readdir(emailSinkDirectory);
  } catch {
    return [];
  }

  const messages: CapturedEmail[] = [];
  const files = entries
    .filter((entry) => entry.endsWith(".json"))
    .sort()
    .reverse();

  for (const file of files) {
    try {
      const message = JSON.parse(
        await readFile(path.join(emailSinkDirectory, file), "utf8"),
      ) as CapturedEmail;
      if (message.to === to && message.subject.includes(subjectIncludes)) {
        messages.push(message);
      }
    } catch {
      // A message may still be mid-write; the caller polls again.
    }
  }

  return messages;
}

export function extractTokenFromBody(body: string, pathname: string): string | null {
  const escapedPath = pathname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = body.match(new RegExp(`${escapedPath}\\?token=([^\\s]+)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export function extractTokenFromUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.searchParams.get("token");
  } catch {
    return null;
  }
}
