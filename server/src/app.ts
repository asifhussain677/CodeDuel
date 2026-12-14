import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AppConfig } from "./config.js";
import { createAuthMiddleware } from "./middleware/auth.js";
import type { LeetCodeClient } from "./services/leetcode.js";
import type { MatchManager } from "./services/matchManager.js";
import { MatchmakingQueue } from "./services/matchmaking.js";
import { createVerifyRouter } from "./routes/verify.js";
import { createChallengesRouter } from "./routes/challenges.js";
import { createMatchesRouter } from "./routes/matches.js";
import { createMatchmakingRouter } from "./routes/matchmaking.js";

function createLimiter(windowMs: number, limit: number) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Too many requests. Please slow down." },
  });
}

export function createApp({
  config,
  supabase,
  leetcode,
  matchManager,
  matchmaking,
}: {
  config: AppConfig;
  supabase: SupabaseClient;
  leetcode: LeetCodeClient;
  matchManager: MatchManager;
  matchmaking?: MatchmakingQueue;
}) {
  const app = express();
  const requireAuth = createAuthMiddleware(supabase, {
    supabaseUrl: config.supabaseUrl,
  });
  const matchmakingQueue =
    matchmaking ??
    new MatchmakingQueue({
      supabase,
      leetcode,
      matchManager,
      maxActiveDuels: config.maxActiveDuels,
    });

  app.disable("x-powered-by");
  if (config.trustProxy > 0) {
    app.set("trust proxy", config.trustProxy);
  }

  app.use(
    helmet({
      frameguard: { action: "deny" },
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    })
  );

  const allowedOrigins = new Set(config.corsOrigins);
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      methods: ["GET", "POST", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
      credentials: true,
      maxAge: 600,
    })
  );

  app.use(express.json({ limit: "16kb" }));

  const globalApiLimiter = createLimiter(60_000, 120);
  const verifyLimiter = createLimiter(15 * 60_000, 10);
  const challengeLimiter = createLimiter(5 * 60_000, 30);
  const matchLimiter = createLimiter(5 * 60_000, 60);
  const matchmakingLimiter = createLimiter(60_000, 60);

  app.use("/api", globalApiLimiter);

  app.get("/api/health", (_req, res) => {
    const base = {
      status: "ok",
      activeMatches: matchManager.getActiveMatchCount(),
      maxActiveMatches: config.maxActiveDuels,
    };
    if (config.nodeEnv === "production") {
      res.json(base);
      return;
    }
    res.json({
      ...base,
      catalog: leetcode.getCatalogCounts(),
      leetcode: leetcode.getRateLimitStatus(),
      matchmaking: matchmakingQueue.getQueuedCounts(),
    });
  });

  app.use(
    "/api/verify",
    verifyLimiter,
    createVerifyRouter(supabase, leetcode, requireAuth)
  );
  app.use(
    "/api/challenges",
    challengeLimiter,
    createChallengesRouter(
      supabase,
      leetcode,
      matchManager,
      requireAuth,
      config.maxActiveDuels
    )
  );
  app.use(
    "/api/matches",
    matchLimiter,
    createMatchesRouter(supabase, matchManager, requireAuth)
  );
  app.use(
    "/api/matchmaking",
    matchmakingLimiter,
    createMatchmakingRouter(matchmakingQueue, requireAuth)
  );

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const httpErr = err as { status?: number; statusCode?: number; type?: string; message?: string } | null;
    const status = httpErr?.status ?? httpErr?.statusCode;
    if (status === 413 || httpErr?.type === "entity.too.large") {
      res.status(413).json({ error: "Request payload too large" });
      return;
    }
    if (status === 400 || httpErr?.type === "entity.parse.failed") {
      res.status(400).json({ error: "Invalid JSON request body" });
      return;
    }

    console.error("[Express Error]", err);
    res.status(500).json({
      error:
        config.nodeEnv !== "production" && err instanceof Error
          ? err.message
          : "Internal server error",
    });
  });

  return app;
}
