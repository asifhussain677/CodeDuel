import { Router, type RequestHandler } from "express";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { MatchHttpError, type MatchManager } from "../services/matchManager.js";

const uuidSchema = z.string().uuid();

export function createMatchesRouter(
  supabase: SupabaseClient,
  matchManager: MatchManager,
  requireAuth: RequestHandler
): Router {
  const router = Router();

  router.get("/:id", requireAuth, async (req, res) => {
    const matchId = String(req.params.id);
    if (!uuidSchema.safeParse(matchId).success) {
      res.status(400).json({ error: "Invalid match ID" });
      return;
    }

    const [{ data: match }, { data: solves }] = await Promise.all([
      supabase.from("matches").select("*").eq("id", matchId).maybeSingle(),
      supabase
        .from("match_solves")
        .select("*")
        .eq("match_id", matchId)
        .order("solved_at", { ascending: true }),
    ]);

    if (!match) {
      res.status(404).json({ error: "Match not found" });
      return;
    }

    res.json({
      match,
      solves: solves ?? [],
      serverNow: new Date().toISOString(),
    });
  });

  router.post(
    "/:id/poll",
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const matchId = String(req.params.id);
      if (!uuidSchema.safeParse(matchId).success) {
        res.status(400).json({ error: "Invalid match ID" });
        return;
      }

      try {
        const result = await matchManager.triggerManualPoll(
          matchId,
          req.userId!
        );
        res.json({
          ...result,
          serverNow: new Date().toISOString(),
        });
      } catch (err) {
        if (err instanceof MatchHttpError) {
          res
            .status(err.statusCode)
            .json({ error: err.message, ...(err.extra ?? {}) });
          return;
        }
        throw err;
      }
    }
  );

  router.post(
    "/:id/forfeit",
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const matchId = String(req.params.id);
      if (!uuidSchema.safeParse(matchId).success) {
        res.status(400).json({ error: "Invalid match ID" });
        return;
      }

      try {
        const match = await matchManager.forfeitMatch(matchId, req.userId!);
        res.json({ match });
      } catch (err) {
        if (err instanceof MatchHttpError) {
          res
            .status(err.statusCode)
            .json({ error: err.message, ...(err.extra ?? {}) });
          return;
        }
        throw err;
      }
    }
  );

  return router;
}
