import { Router, type RequestHandler } from "express";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import {
  RECENT_SOLVE_EXCLUDE_WINDOW_MS,
  filterRecentSubmissionSlugs,
  type LeetCodeClient,
} from "../services/leetcode.js";
import type { MatchManager } from "../services/matchManager.js";
import type { ChallengeRow, MatchRow, ProfileRow } from "../types.js";

const uuidSchema = z.string().uuid();

export function createChallengesRouter(
  supabase: SupabaseClient,
  leetcode: LeetCodeClient,
  matchManager: MatchManager,
  requireAuth: RequestHandler,
  maxActiveDuels = 20
): Router {
  const router = Router();

  router.post(
    "/:id/accept",
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const challengeId = String(req.params.id);
      if (!uuidSchema.safeParse(challengeId).success) {
        res.status(400).json({ error: "Invalid challenge ID" });
        return;
      }

      const userId = req.userId!;

      const { data: challengeData, error: challengeErr } = await supabase
        .from("challenges")
        .select("*")
        .eq("id", challengeId)
        .maybeSingle();

      if (challengeErr || !challengeData) {
        res.status(404).json({ error: "Challenge not found" });
        return;
      }

      const challenge = challengeData as ChallengeRow;

      if (challenge.opponent_id !== userId) {
        res.status(403).json({
          error: "Only the challenged opponent can accept this duel",
        });
        return;
      }

      if (challenge.status !== "pending") {
        res.status(409).json({
          error: `Challenge is already ${challenge.status}`,
        });
        return;
      }

      if (Date.parse(challenge.expires_at) <= Date.now()) {
        await supabase
          .from("challenges")
          .update({ status: "expired" })
          .eq("id", challengeId)
          .eq("status", "pending");

        res.status(400).json({ error: "Challenge has expired" });
        return;
      }

      // Verify both participants have verified LeetCode handles
      const { data: profilesData } = await supabase
        .from("profiles")
        .select("*")
        .in("id", [challenge.challenger_id, challenge.opponent_id]);

      const profiles = (profilesData ?? []) as ProfileRow[];
      const challenger = profiles.find((p) => p.id === challenge.challenger_id);
      const opponent = profiles.find((p) => p.id === challenge.opponent_id);

      if (
        !challenger ||
        !opponent ||
        !challenger.leetcode_verified ||
        !opponent.leetcode_verified ||
        !challenger.leetcode_username ||
        !opponent.leetcode_username
      ) {
        res.status(400).json({
          error: "Both players must have verified LeetCode handles to start",
        });
        return;
      }

      // Ensure neither player is already in an active match
      const { data: activeMatches } = await supabase
        .from("matches")
        .select("id")
        .eq("status", "active")
        .or(
          `player1_id.eq.${challenger.id},player2_id.eq.${challenger.id},player1_id.eq.${opponent.id},player2_id.eq.${opponent.id}`
        )
        .limit(1);

      if (activeMatches && activeMatches.length > 0) {
        res.status(409).json({
          error: "One of the players is already in an active duel",
        });
        return;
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
        res.status(503).json({
          error: `Arena is at capacity (${currentActive}/${maxActiveDuels} live duels). Try again in a minute.`,
          activeDuels: currentActive,
          maxActiveDuels,
        });
        return;
      }

      // Atomically claim the pending challenge before spawning the match
      const { data: claimedChallenge } = await supabase
        .from("challenges")
        .update({ status: "accepted" })
        .eq("id", challengeId)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();

      if (!claimedChallenge) {
        res.status(409).json({ error: "Challenge was already processed" });
        return;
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
          [challenger.leetcode_username, opponent.leetcode_username],
          50
        ),
        supabase
          .from("match_solves")
          .select("problem_slug")
          .in("user_id", [challenger.id, opponent.id])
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
        problems = await leetcode.pickDuelProblems(
          challenge.difficulties,
          excludeSlugs
        );
      } catch (err) {
        await supabase
          .from("challenges")
          .update({ status: "pending" })
          .eq("id", challengeId);
        res.status(502).json({
          error:
            err instanceof Error
              ? err.message
              : "Failed to select LeetCode problems",
        });
        return;
      }

      const startedAt = new Date();
      const endsAt = new Date(
        startedAt.getTime() + challenge.duration_minutes * 60 * 1000
      );

      const { data: createdMatch, error: createErr } = await supabase
        .from("matches")
        .insert({
          challenge_id: challenge.id,
          player1_id: challenger.id,
          player2_id: opponent.id,
          problems,
          duration_minutes: challenge.duration_minutes,
          status: "active",
          started_at: startedAt.toISOString(),
          ends_at: endsAt.toISOString(),
          player1_rating_before: challenger.rating,
          player2_rating_before: opponent.rating,
        })
        .select("*")
        .single();

      if (createErr || !createdMatch) {
        console.error(
          "[Challenges] Failed to create match:",
          createErr?.message ?? "Unknown error"
        );
        await supabase
          .from("challenges")
          .update({ status: "pending" })
          .eq("id", challengeId);
        res.status(500).json({
          error: "Failed to create match",
        });
        return;
      }

      const match = createdMatch as MatchRow;
      matchManager.startTrackingMatch(
        match.id,
        match.ends_at,
        match.started_at
      );

      res.status(201).json({ match });
    }
  );

  return router;
}
