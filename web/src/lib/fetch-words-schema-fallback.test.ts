import { describe, expect, it, vi } from "vitest";

const selects: string[] = [];

vi.mock("./supabase", () => ({
  getSupabase: () => ({
    from: () => {
      const q = {
        __columns: "",
        select(columns: string) {
          selects.push(columns);
          q.__columns = columns;
          return q;
        },
        order: () => q,
        range: () => {
          // Simulate a database that still lacks migration 018 columns.
          if (q.__columns.includes("review_box")) {
            return Promise.resolve({
              data: null,
              error: { message: 'column words.review_box does not exist' },
            });
          }
          return Promise.resolve({ data: [], error: null });
        },
        update: () => q,
      };
      return q;
    },
  }),
}));

import { fetchWords } from "./api";
import { WORD_COLUMNS_V3 } from "./schemas";

describe("fetchWords column fallback", () => {
  it("probes once, then reuses the column set that works", async () => {
    await fetchWords();
    const probesOnFirstLoad = selects.length;
    expect(probesOnFirstLoad).toBe(2); // V4 rejected, V3 accepted

    await fetchWords();
    expect(selects.length - probesOnFirstLoad).toBe(1); // no re-probing
    expect(selects[selects.length - 1]).toBe(WORD_COLUMNS_V3);
  });
});
