import type { SupabaseClient } from "@supabase/supabase-js";
import {
  RECENT_SOLVE_EXCLUDE_WINDOW_MS,
  filterRecentSubmissionSlugs,
  type LeetCodeClient,
} from "./leetcode.js";
import type { MatchManager } from "./matchManager.js";
import type { Difficulty, MatchRow, ProfileRow } from "../types.js";

export class MatchSpawnError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly extra?: Record<string, unknown>
  ) {
    super(message);
    this.name = "MatchSpawnError";
  }
}

export async function spawnDuelMatch({
  supabase,
  leetcode,
  matchManager,
  player1,
  player2,
  difficulties,
  durationMinutes,
  maxActiveDuels,
  challengeId = null,
}: {
  supabase: SupabaseClient;
  leetcode: LeetCodeClient;
  matchManager: MatchManager;
  player1: ProfileRow;
  player2: ProfileRow;
  difficulties: [Difficulty, Difficulty, Difficulty];
  durationMinutes: number;
  maxActiveDuels: number;
  challengeId?: string | null;
}): Promise<MatchRow> {
  if (
    !player1.leetcode_verified ||
    !player2.leetcode_verified ||
    !player1.leetcode_username ||
    !player2.leetcode_username
  ) {
    throw new MatchSpawnError(
      400,
      "Both players must have verified LeetCode handles to start"
    );
  }

  // Ensure neither player is already in an active match
  const { data: activeMatches } = await supabase
    .from("matches")
    .select("id")
    .eq("status", "active")
    .or(
      `player1_id.eq.${player1.id},player2_id.eq.${player1.id},player1_id.eq.${player2.id},player2_id.eq.${player2.id}`
    )
    .limit(1);

  if (activeMatches && activeMatches.length > 0) {
    throw new MatchSpawnError(
      409,
      "One of the players is already in an active duel"
    );
  }

  // Enforce global concurrent active duel capacity
  const { count: activeCount, error: countErr } = await supabase
    .from("matches")
    .select("id", { count: "exact", head: true })
    .eq("status", "active");

  const currentActive = Math.max(
    matchManager.getActiveMatchCount(),
    countErr || activeCount === null ? 0 : activeCount
  );

  if (currentActive >= maxActiveDuels) {
    throw new MatchSpawnError(
      503,
      `Arena is at capacity (${currentActive}/${maxActiveDuels} live duels). Try again in a minute.`,
      {
        activeDuels: currentActive,
        maxActiveDuels,
      }
    );
  }

  // Best-effort exclude problems solved by either player in the last 48 hours
  // (combines LeetCode recent ACs and CodeDuel match_solves)
  const nowMs = Date.now();
  const cutoffIso = new Date(
    nowMs - RECENT_SOLVE_EXCLUDE_WINDOW_MS
  ).toISOString();
  const excludeSlugs = new Set<string>();

  const [lcBatchResult, dbSolvesResult] = await Promise.allSettled([
    leetcode.fetchRecentAcSubmissionsBatch(
      [player1.leetcode_username, player2.leetcode_username],
      50
    ),
    supabase
      .from("match_solves")
      .select("problem_slug")
      .in("user_id", [player1.id, player2.id])
      .gte("solved_at", cutoffIso),
  ]);

  if (lcBatchResult.status === "fulfilled") {
    for (const submissions of lcBatchResult.value.values()) {
      for (const slug of filterRecentSubmissionSlugs(
        submissions,
        nowMs,
        RECENT_SOLVE_EXCLUDE_WINDOW_MS
      )) {
        excludeSlugs.add(slug);
      }
    }
  }

  if (
    dbSolvesResult.status === "fulfilled" &&
    !dbSolvesResult.value.error &&
    Array.isArray(dbSolvesResult.value.data)
  ) {
    for (const row of dbSolvesResult.value.data as Array<{
      problem_slug: string | null;
    }>) {
      if (row.problem_slug) {
        excludeSlugs.add(row.problem_slug);
      }
    }
  }

  let problems;
  try {
    problems = await leetcode.pickDuelProblems(difficulties, excludeSlugs);
  } catch (err) {
    throw new MatchSpawnError(
      502,
      err instanceof Error ? err.message : "Failed to select LeetCode problems"
    );
  }

  const startedAt = new Date();
  const endsAt = new Date(startedAt.getTime() + durationMinutes * 60 * 1000);

  const { data: createdMatch, error: createErr } = await supabase
    .from("matches")
    .insert({
      challenge_id: challengeId,
      player1_id: player1.id,
      player2_id: player2.id,
      problems,
      duration_minutes: durationMinutes,
      status: "active",
      started_at: startedAt.toISOString(),
      ends_at: endsAt.toISOString(),
      player1_rating_before: player1.rating,
      player2_rating_before: player2.rating,
    })
    .select("*")
    .single();

  if (createErr || !createdMatch) {
    console.error(
      "[MatchSpawner] Failed to create match:",
      createErr?.message ?? "Unknown error"
    );
    throw new MatchSpawnError(500, "Failed to create match");
  }

  const match = createdMatch as MatchRow;
  matchManager.startTrackingMatch(match.id, match.ends_at, match.started_at);
  return match;
}
