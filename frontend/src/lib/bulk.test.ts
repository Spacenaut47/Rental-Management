import { describe, expect, it } from "vitest";
import { runBulkDelete } from "./bulk";

describe("runBulkDelete", () => {
  it("reports full success", async () => {
    const outcome = await runBulkDelete([1, 2], async () => {}, "unit", "units");
    expect(outcome).toEqual({
      succeeded: [1, 2],
      failed: 0,
      message: "2 units deleted",
      severity: "success",
    });
  });

  it("reports partial success with only succeeded IDs", async () => {
    const outcome = await runBulkDelete(
      [1, 2, 3],
      async (id) => {
        if (id === 2) throw new Error("In use");
      },
      "unit",
      "units",
    );
    expect(outcome).toEqual({
      succeeded: [1, 3],
      failed: 1,
      message: "Deleted 2 of 3 units; 1 failed.",
      severity: "error",
    });
  });

  it("reports full failure using the first server message", async () => {
    const outcome = await runBulkDelete(
      [1],
      async () => {
        throw new Error("Cannot delete");
      },
      "unit",
      "units",
    );
    expect(outcome).toEqual({
      succeeded: [],
      failed: 1,
      message: "Cannot delete",
      severity: "error",
    });
  });
});
