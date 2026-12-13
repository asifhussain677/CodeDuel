import { describe, expect, it } from "vitest";
import {
  DIFFICULTY_POINTS,
  calculateMaxPoints,
  formatCountdown,
  formatSolveElapsed,
} from "@/lib/scoring";

describe("scoring helpers", () => {
  it("assigns expected weights per difficulty", () => {
    expect(DIFFICULTY_POINTS).toEqual({
      Easy: 100,
      Medium: 250,
      Hard: 500,
    });
  });

  it("calculates max points across 3 slots", () => {
    expect(calculateMaxPoints(["Easy", "Easy", "Easy"])).toBe(300);
    expect(calculateMaxPoints(["Easy", "Medium", "Hard"])).toBe(850);
    expect(calculateMaxPoints(["Hard", "Hard", "Hard"])).toBe(1500);
  });

  it("formats countdown for future, zero, and expired timestamps", () => {
    const base = Date.UTC(2026, 11, 13, 12, 0, 0);
    expect(
      formatCountdown(new Date(base + 120_000).toISOString(), base)
    ).toBe("2:00");
    expect(
      formatCountdown(new Date(base + 65_200).toISOString(), base)
    ).toBe("1:06");
    expect(formatCountdown(new Date(base).toISOString(), base)).toBe("0:00");
    expect(
      formatCountdown(new Date(base - 15_000).toISOString(), base)
    ).toBe("0:00");
  });

  it("formats solve elapsed durations under and over 1 hour", () => {
    const start = "2026-12-13T12:00:00.000Z";
    expect(formatSolveElapsed(start, "2026-12-13T12:04:12.000Z")).toBe(
      "04:12"
    );
    expect(formatSolveElapsed(start, "2026-12-13T13:05:09.000Z")).toBe(
      "1:05:09"
    );
    expect(formatSolveElapsed(start, "2026-12-13T11:59:50.000Z")).toBe(
      "00:00"
    );
    expect(formatSolveElapsed("invalid", start)).toBe("00:00");
  });
});
