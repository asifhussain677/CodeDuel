import type { Difficulty, MatchSolveRow } from "../types.js";

export const DIFFICULTY_POINTS: Record<Difficulty, number> = {
  Easy: 100,
  Medium: 250,
  Hard: 500,
};

export const FORFEIT_UNRATED_GRACE_MS = 2 * 60 * 1000;

export interface ForfeitUnratedInput {
  startedAtMs: number;
  forfeitedAtMs: number;
  totalSolves: number;
  opponentHasScored: boolean;
}

export function isForfeitUnrated({
  startedAtMs,
  forfeitedAtMs,
  totalSolves,
  opponentHasScored,
}: ForfeitUnratedInput): boolean {
  if (opponentHasScored) return false;
  if (totalSolves === 0) return true;
  if (!Number.isFinite(startedAtMs) || !Number.isFinite(forfeitedAtMs)) {
    return false;
  }
  return forfeitedAtMs - startedAtMs <= FORFEIT_UNRATED_GRACE_MS;
}

export interface EloCalculationInput {
  player1Rating: number;
  player2Rating: number;
  result: "player1" | "player2" | "draw";
  isZeroZeroTimeout?: boolean;
  isUnrated?: boolean;
  kFactor?: number;
}

export interface EloCalculationResult {
  player1After: number;
  player2After: number;
  player1Delta: number;
  player2Delta: number;
}

export function calculateElo({
  player1Rating,
  player2Rating,
  result,
  isZeroZeroTimeout = false,
  isUnrated = false,
  kFactor = 32,
}: EloCalculationInput): EloCalculationResult {
  if (isUnrated || (result === "draw" && isZeroZeroTimeout)) {
    return {
      player1After: player1Rating,
      player2After: player2Rating,
      player1Delta: 0,
      player2Delta: 0,
    };
  }

  const expected1 = 1 / (1 + 10 ** ((player2Rating - player1Rating) / 400));
  const score1 = result === "player1" ? 1 : result === "player2" ? 0 : 0.5;
  const rawDelta1 = Math.round(kFactor * (score1 - expected1));

  const player1After = Math.max(100, player1Rating + rawDelta1);
  const player2After = Math.max(100, player2Rating - rawDelta1);

  return {
    player1After,
    player2After,
    player1Delta: player1After - player1Rating,
    player2Delta: player2After - player2Rating,
  };
}

export interface MatchOutcome {
  player1Score: number;
  player2Score: number;
  player1SolveCount: number;
  player2SolveCount: number;
  winnerId: string | null;
  isDraw: boolean;
  isZeroZeroTimeout: boolean;
}

export function determineMatchOutcome({
  player1Id,
  player2Id,
  solves,
}: {
  player1Id: string;
  player2Id: string;
  solves: Pick<MatchSolveRow, "user_id" | "points" | "solved_at">[];
}): MatchOutcome {
  let player1Score = 0;
  let player2Score = 0;
  let player1SolveCount = 0;
  let player2SolveCount = 0;
  let player1LastMs = 0;
  let player2LastMs = 0;

  for (const solve of solves) {
    const ts = Date.parse(solve.solved_at);
    if (solve.user_id === player1Id) {
      player1Score += solve.points;
      player1SolveCount += 1;
      if (Number.isFinite(ts) && ts > player1LastMs) {
        player1LastMs = ts;
      }
    } else if (solve.user_id === player2Id) {
      player2Score += solve.points;
      player2SolveCount += 1;
      if (Number.isFinite(ts) && ts > player2LastMs) {
        player2LastMs = ts;
      }
    }
  }

  if (player1Score > player2Score) {
    return {
      player1Score,
      player2Score,
      player1SolveCount,
      player2SolveCount,
      winnerId: player1Id,
      isDraw: false,
      isZeroZeroTimeout: false,
    };
  }

  if (player2Score > player1Score) {
    return {
      player1Score,
      player2Score,
      player1SolveCount,
      player2SolveCount,
      winnerId: player2Id,
      isDraw: false,
      isZeroZeroTimeout: false,
    };
  }

  if (player1Score === 0) {
    return {
      player1Score,
      player2Score,
      player1SolveCount,
      player2SolveCount,
      winnerId: null,
      isDraw: true,
      isZeroZeroTimeout: true,
    };
  }

  if (player1LastMs < player2LastMs) {
    return {
      player1Score,
      player2Score,
      player1SolveCount,
      player2SolveCount,
      winnerId: player1Id,
      isDraw: false,
      isZeroZeroTimeout: false,
    };
  }

  if (player2LastMs < player1LastMs) {
    return {
      player1Score,
      player2Score,
      player1SolveCount,
      player2SolveCount,
      winnerId: player2Id,
      isDraw: false,
      isZeroZeroTimeout: false,
    };
  }

  return {
    player1Score,
    player2Score,
    player1SolveCount,
    player2SolveCount,
    winnerId: null,
    isDraw: true,
    isZeroZeroTimeout: false,
  };
}
