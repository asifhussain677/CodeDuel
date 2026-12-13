import { describe, expect, it } from "vitest";
import {
  DIFFICULTY_POINTS,
  FORFEIT_UNRATED_GRACE_MS,
  calculateElo,
  determineMatchOutcome,
  isForfeitUnrated,
} from "./elo.js";

describe("calculateElo", () => {
  it("computes symmetric +16 / -16 for equal ratings", () => {
    const res = calculateElo({
      player1Rating: 1200,
      player2Rating: 1200,
      result: "player1",
    });
    expect(res).toEqual({
      player1After: 1216,
      player2After: 1184,
      player1Delta: 16,
      player2Delta: -16,
    });
  });

  it("rewards upsets more than expected wins", () => {
    const upset = calculateElo({
      player1Rating: 1000,
      player2Rating: 1400,
      result: "player1",
    });
    expect(upset.player1Delta).toBeGreaterThan(25);
    expect(upset.player2Delta).toBe(-upset.player1Delta);

    const expected = calculateElo({
      player1Rating: 1400,
      player2Rating: 1000,
      result: "player1",
    });
    expect(expected.player1Delta).toBeLessThan(6);
  });

  it("keeps 0 delta on 0-0 timeout draw", () => {
    const res = calculateElo({
      player1Rating: 1500,
      player2Rating: 1100,
      result: "draw",
      isZeroZeroTimeout: true,
    });
    expect(res).toEqual({
      player1After: 1500,
      player2After: 1100,
      player1Delta: 0,
      player2Delta: 0,
    });
  });

  it("keeps 0 delta for both players when unrated (forfeit)", () => {
    const p1Win = calculateElo({
      player1Rating: 1500,
      player2Rating: 1100,
      result: "player1",
      isUnrated: true,
    });
    expect(p1Win).toEqual({
      player1After: 1500,
      player2After: 1100,
      player1Delta: 0,
      player2Delta: 0,
    });

    const p2Win = calculateElo({
      player1Rating: 1200,
      player2Rating: 1350,
      result: "player2",
      isUnrated: true,
    });
    expect(p2Win).toEqual({
      player1After: 1200,
      player2After: 1350,
      player1Delta: 0,
      player2Delta: 0,
    });
  });

  it("applies standard draw math when players tie with points > 0", () => {
    const res = calculateElo({
      player1Rating: 1400,
      player2Rating: 1200,
      result: "draw",
      isZeroZeroTimeout: false,
    });
    expect(res.player1Delta).toBeLessThan(0);
    expect(res.player2Delta).toBe(-res.player1Delta);
  });

  it("enforces the 100 Elo floor", () => {
    const res = calculateElo({
      player1Rating: 105,
      player2Rating: 105,
      result: "player2",
    });
    expect(res.player1After).toBe(100);
  });
});

describe("determineMatchOutcome", () => {
  it("picks higher weighted score over solve count", () => {
    const outcome = determineMatchOutcome({
      player1Id: "p1",
      player2Id: "p2",
      solves: [
        {
          user_id: "p1",
          points: DIFFICULTY_POINTS.Hard,
          solved_at: "2026-12-13T10:20:00.000Z",
        },
        {
          user_id: "p2",
          points: DIFFICULTY_POINTS.Easy,
          solved_at: "2026-12-13T10:05:00.000Z",
        },
        {
          user_id: "p2",
          points: DIFFICULTY_POINTS.Easy,
          solved_at: "2026-12-13T10:10:00.000Z",
        },
      ],
    });

    expect(outcome.player1Score).toBe(500);
    expect(outcome.player2Score).toBe(200);
    expect(outcome.winnerId).toBe("p1");
    expect(outcome.isDraw).toBe(false);
  });

  it("tie-breaks equal scores by earliest last AC timestamp", () => {
    const outcome = determineMatchOutcome({
      player1Id: "p1",
      player2Id: "p2",
      solves: [
        {
          user_id: "p1",
          points: 250,
          solved_at: "2026-12-13T10:15:00.000Z",
        },
        {
          user_id: "p2",
          points: 250,
          solved_at: "2026-12-13T10:12:00.000Z",
        },
      ],
    });

    expect(outcome.winnerId).toBe("p2");
    expect(outcome.isDraw).toBe(false);
  });

  it("marks 0-0 timeout and exact-millisecond ties appropriately", () => {
    const zeroZero = determineMatchOutcome({
      player1Id: "p1",
      player2Id: "p2",
      solves: [],
    });
    expect(zeroZero.isDraw).toBe(true);
    expect(zeroZero.isZeroZeroTimeout).toBe(true);
    expect(zeroZero.winnerId).toBeNull();

    const exactTie = determineMatchOutcome({
      player1Id: "p1",
      player2Id: "p2",
      solves: [
        {
          user_id: "p1",
          points: 100,
          solved_at: "2026-12-13T10:10:00.000Z",
        },
        {
          user_id: "p2",
          points: 100,
          solved_at: "2026-12-13T10:10:00.000Z",
        },
      ],
    });
    expect(exactTie.isDraw).toBe(true);
    expect(exactTie.isZeroZeroTimeout).toBe(false);
    expect(exactTie.winnerId).toBeNull();
  });
});

describe("isForfeitUnrated", () => {
  const start = Date.parse("2026-12-13T10:00:00.000Z");

  it("returns true when 0 problems have been solved inside or after 2 minutes", () => {
    expect(
      isForfeitUnrated({
        startedAtMs: start,
        forfeitedAtMs: start + 30_000,
        totalSolves: 0,
        opponentHasScored: false,
      })
    ).toBe(true);

    expect(
      isForfeitUnrated({
        startedAtMs: start,
        forfeitedAtMs: start + 10 * 60_000,
        totalSolves: 0,
        opponentHasScored: false,
      })
    ).toBe(true);
  });

  it("returns false whenever the opponent has already scored, even within 2 minutes", () => {
    expect(
      isForfeitUnrated({
        startedAtMs: start,
        forfeitedAtMs: start + 51_000,
        totalSolves: 1,
        opponentHasScored: true,
      })
    ).toBe(false);
  });

  it("returns true when only the forfeiter solved and elapsed time is within 2 minutes", () => {
    expect(
      isForfeitUnrated({
        startedAtMs: start,
        forfeitedAtMs: start + FORFEIT_UNRATED_GRACE_MS,
        totalSolves: 1,
        opponentHasScored: false,
      })
    ).toBe(true);
  });

  it("returns false when only the forfeiter solved and elapsed time exceeds 2 minutes", () => {
    expect(
      isForfeitUnrated({
        startedAtMs: start,
        forfeitedAtMs: start + FORFEIT_UNRATED_GRACE_MS + 1,
        totalSolves: 1,
        opponentHasScored: false,
      })
    ).toBe(false);
  });

  it("returns false when timestamps are invalid and totalSolves > 0", () => {
    expect(
      isForfeitUnrated({
        startedAtMs: Number.NaN,
        forfeitedAtMs: start + 10_000,
        totalSolves: 1,
        opponentHasScored: false,
      })
    ).toBe(false);
  });
});
