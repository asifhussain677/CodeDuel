import { loadConfig } from "./config.js";
import { createSupabaseAdmin } from "./supabase.js";
import { LeetCodeClient } from "./services/leetcode.js";
import { MatchManager } from "./services/matchManager.js";
import { MatchmakingQueue } from "./services/matchmaking.js";
import { createApp } from "./app.js";

async function main() {
  process.on("unhandledRejection", (reason) => {
    console.error("[Engine] Unhandled promise rejection:", reason);
  });

  const config = loadConfig();
  const supabase = createSupabaseAdmin(
    config.supabaseUrl,
    config.supabaseServiceRoleKey
  );
  const leetcode = new LeetCodeClient({
    cacheTtlMs: config.problemCacheTtlMs,
    catalogCachePath: config.catalogCachePath,
    recentAcCacheTtlMs: config.recentAcCacheTtlMs,
    maxConcurrent: config.leetcodeMaxConcurrent,
    minRequestSpacingMs: config.leetcodeMinSpacingMs,
  });
  const matchManager = new MatchManager(
    supabase,
    leetcode,
    config.pollIntervalMs
  );
  const matchmaking = new MatchmakingQueue({
    supabase,
    leetcode,
    matchManager,
    maxActiveDuels: config.maxActiveDuels,
  });

  // Load 24h problem catalog from disk cache or LeetCode (non-fatal if offline; uses fallback)
  try {
    await leetcode.ensureCatalogLoaded();
    console.log(
      "[Engine] LeetCode problem catalog loaded:",
      leetcode.getCatalogCounts()
    );
  } catch (err) {
    console.warn(
      "[Engine] Failed to warm LeetCode catalog, using fallback:",
      err instanceof Error ? err.message : err
    );
  }

  const recovered = await matchManager.recoverActiveMatches();
  if (recovered > 0) {
    console.log(`[Engine] Recovered ${recovered} active match(es) from DB`);
  }

  const app = createApp({
    config,
    supabase,
    leetcode,
    matchManager,
    matchmaking,
  });
  const server = app.listen(config.port, () => {
    console.log(`[Engine] Listening on http://localhost:${config.port}`);
  });

  let shuttingDown = false;
  const handleShutdown = (exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log("[Engine] Shutting down...");
    matchManager.shutdown();
    const forceExit = setTimeout(() => process.exit(exitCode), 5000);
    forceExit.unref();
    server.close(() => process.exit(exitCode));
  };

  process.on("SIGINT", () => handleShutdown(0));
  process.on("SIGTERM", () => handleShutdown(0));
  process.on("uncaughtException", (err) => {
    console.error("[Engine] Uncaught exception:", err);
    handleShutdown(1);
  });
}

main().catch((err) => {
  console.error("[Engine] Fatal startup error:", err);
  process.exit(1);
});
