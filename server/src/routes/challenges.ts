import { Router, type RequestHandler } from "express";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import type { LeetCodeClient } from "../services/leetcode.js";
import type { MatchManager } from "../services/matchManager.js";
import { MatchSpawnError, spawnDuelMatch } from "../services/matchSpawner.js";
import type { ChallengeRow, ProfileRow } from "../types.js";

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

      try {
        const match = await spawnDuelMatch({
          supabase,
          leetcode,
          matchManager,
          player1: challenger,
          player2: opponent,
          difficulties: challenge.difficulties,
          durationMinutes: challenge.duration_minutes,
          maxActiveDuels,
          challengeId: challenge.id,
        });
        res.status(201).json({ match });
      } catch (err) {
        await supabase
          .from("challenges")
          .update({ status: "pending" })
          .eq("id", challengeId);

        if (err instanceof MatchSpawnError) {
          res.status(err.statusCode).json({
            error: err.message,
            ...(err.extra ?? {}),
          });
          return;
        }
        res.status(500).json({ error: "Failed to create match" });
      }
    }
  );

  return router;
}
