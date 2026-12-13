import type { Difficulty } from "@/types/database";

export const DIFFICULTY_POINTS: Record<Difficulty, number> = {
  Easy: 100,
  Medium: 250,
  Hard: 500,
};

export function calculateMaxPoints(difficulties: readonly Difficulty[]): number {
  return difficulties.reduce((sum, diff) => sum + DIFFICULTY_POINTS[diff], 0);
}

export function formatCountdown(expiresAtIso: string, nowMs: number): string {
  const remainingSec = Math.max(
    0,
    Math.ceil((new Date(expiresAtIso).getTime() - nowMs) / 1000)
  );
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatSolveElapsed(
  startedAtIso: string,
  solvedAtIso: string
): string {
  const startedMs = Date.parse(startedAtIso);
  const solvedMs = Date.parse(solvedAtIso);
  if (!Number.isFinite(startedMs) || !Number.isFinite(solvedMs)) {
    return "00:00";
  }

  const elapsedSec = Math.max(0, Math.floor((solvedMs - startedMs) / 1000));
  const hours = Math.floor(elapsedSec / 3600);
  const mins = Math.floor((elapsedSec % 3600) / 60);
  const secs = elapsedSec % 60;

  if (hours > 0) {
    return `${hours}:${mins.toString().padStart(2, "0")}:${secs
      .toString()
      .padStart(2, "0")}`;
  }

  return `${mins.toString().padStart(2, "0")}:${secs
    .toString()
    .padStart(2, "0")}`;
}
