import { describe, expect, it } from "vitest";
import { normalizeLeetCodeHandle } from "@/lib/leetcode";

describe("normalizeLeetCodeHandle", () => {
  it("keeps plain handles trimmed", () => {
    expect(normalizeLeetCodeHandle("  lee215  ")).toBe("lee215");
    expect(normalizeLeetCodeHandle("ASIF_HUSSAIN677")).toBe("ASIF_HUSSAIN677");
  });

  it("extracts handles from LeetCode profile URLs", () => {
    expect(
      normalizeLeetCodeHandle("https://leetcode.com/u/ASIF_HUSSAIN677/")
    ).toBe("ASIF_HUSSAIN677");
    expect(
      normalizeLeetCodeHandle("https://leetcode.com/ASIF_HUSSAIN677/")
    ).toBe("ASIF_HUSSAIN677");
    expect(
      normalizeLeetCodeHandle("http://www.leetcode.com/u/lee215?tab=1")
    ).toBe("lee215");
    expect(normalizeLeetCodeHandle("leetcode.com/u/lee215")).toBe("lee215");
  });

  it("strips optional lc/ prefix", () => {
    expect(normalizeLeetCodeHandle("lc/lee215")).toBe("lee215");
    expect(normalizeLeetCodeHandle("LC/ASIF_HUSSAIN677")).toBe(
      "ASIF_HUSSAIN677"
    );
  });
});
