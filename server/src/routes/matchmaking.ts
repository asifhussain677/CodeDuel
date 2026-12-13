import { Router, type RequestHandler } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import {
  MatchmakingHttpError,
  type MatchmakingQueue,
} from "../services/matchmaking.js";
import { MatchSpawnError } from "../services/matchSpawner.js";

const joinSchema = z.object({
  preset: z.enum(["standard", "blitz", "grinder"]).default("standard"),
});

export function createMatchmakingRouter(
  matchmaking: MatchmakingQueue,
  requireAuth: RequestHandler
): Router {
  const router = Router();

  router.post("/join", requireAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = joinSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid matchmaking preset" });
      return;
    }

    try {
      const result = await matchmaking.join(req.userId!, parsed.data.preset);
      res.json(result);
    } catch (err) {
      if (err instanceof MatchmakingHttpError || err instanceof MatchSpawnError) {
        res.status(err.statusCode).json({
          error: err.message,
          ...(err.extra ?? {}),
        });
        return;
      }
      console.error("[Matchmaking] Failed to join queue:", err);
      res.status(500).json({ error: "Failed to join matchmaking queue" });
    }
  });

  router.get("/status", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const result = await matchmaking.getStatus(req.userId!);
      res.json(result);
    } catch (err) {
      console.error("[Matchmaking] Failed to read status:", err);
      res.status(500).json({ error: "Failed to read matchmaking status" });
    }
  });

  router.post("/leave", requireAuth, (req: AuthenticatedRequest, res) => {
    const result = matchmaking.leave(req.userId!);
    res.json(result);
  });

  return router;
}
