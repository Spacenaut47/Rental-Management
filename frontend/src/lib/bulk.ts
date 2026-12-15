import { getErrorMessage } from "./errors";

export type BulkDeleteOutcome = {
  succeeded: number[];
  failed: number;
  message: string;
  severity: "success" | "error";
};

/**
 * Runs a delete mutation across `ids` with `Promise.allSettled`, returning the
 * succeeded IDs so callers can dismiss only rows that were actually removed.
 */
export async function runBulkDelete(
  ids: number[],
  remove: (id: number) => Promise<unknown>,
  singular: string,
  plural: string,
): Promise<BulkDeleteOutcome> {
  const results = await Promise.allSettled(ids.map((id) => remove(id)));
  const succeeded: number[] = [];
  let firstError: unknown;

  results.forEach((result, index) => {
    if (result.status === "fulfilled") succeeded.push(ids[index]);
    else if (firstError === undefined) firstError = result.reason;
  });

  const failed = ids.length - succeeded.length;
  if (failed === 0) {
    const noun = succeeded.length === 1 ? singular : plural;
    return {
      succeeded,
      failed,
      message: `${succeeded.length} ${noun} deleted`,
      severity: "success",
    };
  }
  if (succeeded.length === 0) {
    return {
      succeeded,
      failed,
      message: getErrorMessage(firstError, `Failed to delete ${plural}.`),
      severity: "error",
    };
  }
  return {
    succeeded,
    failed,
    message: `Deleted ${succeeded.length} of ${ids.length} ${plural}; ${failed} failed.`,
    severity: "error",
  };
}
