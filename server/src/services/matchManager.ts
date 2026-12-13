import type { SupabaseClient } from "@supabase/supabase-js";
import type { LeetCodeClient } from "./leetcode.js";
import {
  calculateElo,
  determineMatchOutcome,
  isForfeitUnrated,
} from "./elo.js";
import type { MatchRow, MatchSolveRow, ProfileRow } from "../types.js";

interface TrackedMatch {
  pollTimer: NodeJS.Timeout | null;
  timeoutTimer: NodeJS.Timeout;
  startedAtMs: number;
  endsAtMs: number;
  lastManualPollAt: number;
}

export function computeNextPollDelayMs({
  nowMs,
  startedAtMs,
  endsAtMs,
  baseIntervalMs,
  initialGraceMs = 30_000,
  endgameWindowMs = 2 * 60 * 1000,
  endgameIntervalMs = 10_000,
  jitterMs = 3_000,
  randomFn = Math.random,
}: {
  nowMs: number;
  startedAtMs: number;
  endsAtMs: number;
  baseIntervalMs: number;
  initialGraceMs?: number;
  endgameWindowMs?: number;
  endgameIntervalMs?: number;
  jitterMs?: number;
  randomFn?: () => number;
}): number {
  const randUnit = randomFn() * 2 - 1;
  const elapsedMs = nowMs - startedAtMs;

  if (Number.isFinite(startedAtMs) && elapsedMs < initialGraceMs) {
    const remainingGrace = initialGraceMs - Math.max(0, elapsedMs);
    const positiveJitter = Math.round(randomFn() * jitterMs);
    return Math.max(3000, remainingGrace + positiveJitter);
  }

  const remainingToEndMs = endsAtMs - nowMs;
  if (Number.isFinite(endsAtMs) && remainingToEndMs <= endgameWindowMs) {
    const endgameJitter = Math.round(randUnit * Math.min(jitterMs, 2000));
    return Math.max(
      3000,
      Math.min(baseIntervalMs, endgameIntervalMs) + endgameJitter
    );
  }

  return Math.max(3000, baseIntervalMs + Math.round(randUnit * jitterMs));
}

export class MatchHttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly extra?: Record<string, unknown>
  ) {
    super(message);
    this.name = "MatchHttpError";
  }
}

export class MatchManager {
  private readonly tracked = new Map<string, TrackedMatch>();
  private readonly pollingPromises = new Map<string, Promise<void>>();
  private readonly finalizingIds = new Set<string>();

  constructor(
    private readonly supabase: SupabaseClient,
    private readonly leetcode: LeetCodeClient,
    private readonly pollIntervalMs = 25_000,
    private readonly pollJitterMs = 3_000
  ) {}

  getActiveMatchCount(): number {
    return this.tracked.size;
  }

  isTrackingMatch(matchId: string): boolean {
    return this.tracked.has(matchId);
  }

  private scheduleNextPoll(matchId: string): void {
    const entry = this.tracked.get(matchId);
    if (!entry) return;

    const delayMs = computeNextPollDelayMs({
      nowMs: Date.now(),
      startedAtMs: entry.startedAtMs,
      endsAtMs: entry.endsAtMs,
      baseIntervalMs: this.pollIntervalMs,
      jitterMs: this.pollJitterMs,
    });

    entry.pollTimer = setTimeout(() => {
      void this.pollMatchOnce(matchId)
        .catch((err) => {
          console.error(
            `[MatchManager] Scheduled poll failed for match ${matchId}:`,
            err instanceof Error ? err.message : err
          );
        })
        .finally(() => {
          if (this.tracked.has(matchId)) {
            this.scheduleNextPoll(matchId);
          }
        });
    }, delayMs);
  }

  startTrackingMatch(
    matchId: string,
    endsAtIso: string,
    startedAtIso?: string
  ): void {
    if (this.tracked.has(matchId)) {
      return;
    }

    const endsAtMs = Date.parse(endsAtIso);
    const startedAtMs = startedAtIso ? Date.parse(startedAtIso) : Date.now();
    const delayMs = Math.max(0, endsAtMs - Date.now());
    const timeoutTimer = setTimeout(() => {
      void this.handleTimeout(matchId);
    }, delayMs);

    this.tracked.set(matchId, {
      pollTimer: null,
      timeoutTimer,
      startedAtMs,
      endsAtMs,
      lastManualPollAt: 0,
    });

    this.scheduleNextPoll(matchId);
  }

  stopTrackingMatch(matchId: string): void {
    const entry = this.tracked.get(matchId);
    if (!entry) return;
    if (entry.pollTimer) {
      clearTimeout(entry.pollTimer);
    }
    clearTimeout(entry.timeoutTimer);
    this.tracked.delete(matchId);
  }

  async recoverActiveMatches(): Promise<number> {
    const { data, error } = await this.supabase
      .from("matches")
      .select("id, started_at, ends_at")
      .eq("status", "active");

    if (error) {
      console.error("[MatchManager] Failed to recover active matches:", error.message);
      return 0;
    }

    const rows = (data ?? []) as Array<{
      id: string;
      started_at: string;
      ends_at: string;
    }>;
    for (const row of rows) {
      this.startTrackingMatch(row.id, row.ends_at, row.started_at);
      void this.pollMatchOnce(row.id).catch((err) => {
        console.error(
          `[MatchManager] Recovery poll failed for match ${row.id}:`,
          err instanceof Error ? err.message : err
        );
      });
    }

    return rows.length;
  }

  async pollMatchOnce(
    matchId: string,
    options?: { forceRefresh?: boolean }
  ): Promise<void> {
    if (this.finalizingIds.has(matchId)) {
      return;
    }

    const existingPoll = this.pollingPromises.get(matchId);
    if (existingPoll) {
      if (!options?.forceRefresh) {
        return;
      }
      await existingPoll;
      if (this.finalizingIds.has(matchId)) {
        return;
      }
    }

    const run = (async () => {
      const { data: matchData, error: matchErr } = await this.supabase
        .from("matches")
        .select("*")
        .eq("id", matchId)
        .maybeSingle();

      if (matchErr || !matchData) {
        this.stopTrackingMatch(matchId);
        return;
      }

      const match = matchData as MatchRow;
      if (match.status !== "active") {
        this.stopTrackingMatch(matchId);
        return;
      }

      const startedAtMs = Date.parse(match.started_at);
      const endsAtMs = Date.parse(match.ends_at);

      const [{ data: profilesData }, { data: existingSolvesData }] =
        await Promise.all([
          this.supabase
            .from("profiles")
            .select("id, leetcode_username")
            .in("id", [match.player1_id, match.player2_id]),
          this.supabase
            .from("match_solves")
            .select("*")
            .eq("match_id", matchId),
        ]);

      const profiles = (profilesData ?? []) as Array<
        Pick<ProfileRow, "id" | "leetcode_username">
      >;
      const existingSolves = (existingSolvesData ?? []) as MatchSolveRow[];
      const solvedKeys = new Set(
        existingSolves.map((s) => `${s.user_id}:${s.problem_slug}`)
      );

      const problemBySlug = new Map(
        match.problems.map((p) => [p.title_slug, p])
      );

      const newSolveRows: Array<{
        match_id: string;
        user_id: string;
        problem_slug: string;
        slot: 1 | 2 | 3;
        points: number;
        leetcode_submission_id: string;
        solved_at: string;
      }> = [];

      const handles = profiles
        .map((p) => p.leetcode_username)
        .filter((h): h is string => Boolean(h));

      if (handles.length > 0) {
        try {
          const batchMap = await this.leetcode.fetchRecentAcSubmissionsBatch(
            handles,
            20,
            { forceRefresh: options?.forceRefresh }
          );

          for (const player of profiles) {
            if (!player.leetcode_username) continue;
            const submissions =
              batchMap.get(player.leetcode_username.trim().toLowerCase()) ?? [];

            // Process oldest-first so the earliest AC submission is kept if multiple match
            const ordered = [...submissions].sort(
              (a, b) => a.timestampMs - b.timestampMs
            );

            for (const sub of ordered) {
              const problem = problemBySlug.get(sub.titleSlug);
              if (!problem) continue;
              if (sub.timestampMs < startedAtMs || sub.timestampMs > endsAtMs) {
                continue;
              }

              const key = `${player.id}:${problem.title_slug}`;
              if (solvedKeys.has(key)) continue;

              solvedKeys.add(key);
              newSolveRows.push({
                match_id: matchId,
                user_id: player.id,
                problem_slug: problem.title_slug,
                slot: problem.slot,
                points: problem.points,
                leetcode_submission_id: sub.id,
                solved_at: new Date(sub.timestampMs).toISOString(),
              });
            }
          }
        } catch (err) {
          console.warn(
            `[MatchManager] LeetCode batched poll failed for match ${matchId}:`,
            err instanceof Error ? err.message : err
          );
        }
      }

      if (newSolveRows.length > 0) {
        const { error: upsertErr } = await this.supabase
          .from("match_solves")
          .upsert(newSolveRows, {
            onConflict: "match_id,user_id,problem_slug",
            ignoreDuplicates: true,
          });

        if (upsertErr) {
          console.error(
            `[MatchManager] Failed to insert solves for match ${matchId}:`,
            upsertErr.message
          );
        }
      }

      const { data: latestSolvesData } = await this.supabase
        .from("match_solves")
        .select("*")
        .eq("match_id", matchId)
        .order("solved_at", { ascending: true });

      const latestSolves = (latestSolvesData ?? existingSolves) as MatchSolveRow[];
      const outcome = determineMatchOutcome({
        player1Id: match.player1_id,
        player2Id: match.player2_id,
        solves: latestSolves,
      });

      if (
        outcome.player1Score !== match.player1_score ||
        outcome.player2Score !== match.player2_score
      ) {
        await this.supabase
          .from("matches")
          .update({
            player1_score: outcome.player1Score,
            player2_score: outcome.player2Score,
          })
          .eq("id", matchId)
          .eq("status", "active");
      }

      if (outcome.player1SolveCount >= 3 || outcome.player2SolveCount >= 3) {
        await this.finalizeMatch(matchId, "all_solved");
        return;
      }

      if (Date.now() >= endsAtMs) {
        await this.finalizeMatch(matchId, "timeout");
      }
    })();

    this.pollingPromises.set(matchId, run);
    try {
      await run;
    } finally {
      if (this.pollingPromises.get(matchId) === run) {
        this.pollingPromises.delete(matchId);
      }
    }
  }

  private async handleTimeout(matchId: string): Promise<void> {
    try {
      await this.pollMatchOnce(matchId, { forceRefresh: true });
    } catch (err) {
      console.error(
        `[MatchManager] Final pre-timeout poll failed for match ${matchId}:`,
        err instanceof Error ? err.message : err
      );
    }

    try {
      await this.finalizeMatch(matchId, "timeout");
    } catch (err) {
      console.error(
        `[MatchManager] Timeout finalization failed for match ${matchId}:`,
        err instanceof Error ? err.message : err
      );
    }
  }

  async triggerManualPoll(
    matchId: string,
    userId: string
  ): Promise<{ match: MatchRow; solves: MatchSolveRow[] }> {
    const { data: matchData } = await this.supabase
      .from("matches")
      .select("*")
      .eq("id", matchId)
      .maybeSingle();

    if (!matchData) {
      throw new MatchHttpError(404, "Match not found");
    }

    const match = matchData as MatchRow;
    if (match.player1_id !== userId && match.player2_id !== userId) {
      throw new MatchHttpError(403, "You are not a participant in this match");
    }

    if (match.status === "active") {
      const entry = this.tracked.get(matchId);
      const now = Date.now();
      if (entry && now - entry.lastManualPollAt < 5000) {
        const retryAfterMs = 5000 - (now - entry.lastManualPollAt);
        throw new MatchHttpError(429, "Please wait before polling again", {
          retryAfterMs,
        });
      }
      if (entry) {
        entry.lastManualPollAt = now;
      }
      await this.pollMatchOnce(matchId, { forceRefresh: true });
    }

    const [{ data: freshMatch }, { data: freshSolves }] = await Promise.all([
      this.supabase.from("matches").select("*").eq("id", matchId).single(),
      this.supabase
        .from("match_solves")
        .select("*")
        .eq("match_id", matchId)
        .order("solved_at", { ascending: true }),
    ]);

    return {
      match: freshMatch as MatchRow,
      solves: (freshSolves ?? []) as MatchSolveRow[],
    };
  }

  async forfeitMatch(
    matchId: string,
    forfeitingUserId: string
  ): Promise<MatchRow> {
    const { data: matchData } = await this.supabase
      .from("matches")
      .select("*")
      .eq("id", matchId)
      .maybeSingle();

    if (!matchData) {
      throw new MatchHttpError(404, "Match not found");
    }

    const match = matchData as MatchRow;
    if (
      match.player1_id !== forfeitingUserId &&
      match.player2_id !== forfeitingUserId
    ) {
      throw new MatchHttpError(403, "You are not a participant in this match");
    }

    if (match.status !== "active") {
      throw new MatchHttpError(400, "Match is already completed");
    }

    const forcedWinnerId =
      forfeitingUserId === match.player1_id
        ? match.player2_id
        : match.player1_id;

    // Fetch latest LeetCode ACs before evaluating whether the opponent already scored
    await this.pollMatchOnce(matchId, { forceRefresh: true });

    const finalized = await this.finalizeMatch(
      matchId,
      "forfeit",
      forcedWinnerId
    );
    if (!finalized) {
      throw new MatchHttpError(409, "Match already finalized");
    }

    return finalized;
  }

  async finalizeMatch(
    matchId: string,
    endReason: "all_solved" | "timeout" | "forfeit",
    forcedWinnerId?: string
  ): Promise<MatchRow | null> {
    if (this.finalizingIds.has(matchId)) {
      const { data } = await this.supabase
        .from("matches")
        .select("*")
        .eq("id", matchId)
        .maybeSingle();
      return (data as MatchRow | null) ?? null;
    }

    this.finalizingIds.add(matchId);
    try {
      const { data: matchData } = await this.supabase
        .from("matches")
        .select("*")
        .eq("id", matchId)
        .maybeSingle();

      if (!matchData) {
        this.stopTrackingMatch(matchId);
        return null;
      }

      const match = matchData as MatchRow;
      if (match.status !== "active") {
        this.stopTrackingMatch(matchId);
        return match;
      }

      const [{ data: solvesData }, { data: profilesData }] = await Promise.all([
        this.supabase
          .from("match_solves")
          .select("*")
          .eq("match_id", matchId)
          .order("solved_at", { ascending: true }),
        this.supabase
          .from("profiles")
          .select("id, rating, wins, losses, draws")
          .in("id", [match.player1_id, match.player2_id]),
      ]);

      const solves = (solvesData ?? []) as MatchSolveRow[];
      const outcome = determineMatchOutcome({
        player1Id: match.player1_id,
        player2Id: match.player2_id,
        solves,
      });

      const winnerId = forcedWinnerId ?? outcome.winnerId;
      const isDraw = forcedWinnerId ? false : outcome.isDraw;
      const isZeroZeroTimeout = forcedWinnerId
        ? false
        : outcome.isZeroZeroTimeout;

      const profiles = (profilesData ?? []) as Array<
        Pick<ProfileRow, "id" | "rating" | "wins" | "losses" | "draws">
      >;
      const p1Profile = profiles.find((p) => p.id === match.player1_id);
      const p2Profile = profiles.find((p) => p.id === match.player2_id);

      const p1RatingBefore = p1Profile?.rating ?? match.player1_rating_before;
      const p2RatingBefore = p2Profile?.rating ?? match.player2_rating_before;

      const eloResult: "player1" | "player2" | "draw" = isDraw
        ? "draw"
        : winnerId === match.player1_id
        ? "player1"
        : "player2";

      const opponentScore =
        forcedWinnerId === match.player1_id
          ? outcome.player1Score
          : forcedWinnerId === match.player2_id
          ? outcome.player2Score
          : 0;

      const isUnrated =
        endReason === "forfeit" &&
        isForfeitUnrated({
          startedAtMs: Date.parse(match.started_at),
          forfeitedAtMs: Date.now(),
          totalSolves: outcome.player1SolveCount + outcome.player2SolveCount,
          opponentHasScored: opponentScore > 0,
        });

      const elo = calculateElo({
        player1Rating: p1RatingBefore,
        player2Rating: p2RatingBefore,
        result: eloResult,
        isZeroZeroTimeout,
        isUnrated,
      });

      const { data: updatedMatch, error: updateErr } = await this.supabase
        .from("matches")
        .update({
          status: "completed",
          ended_at: new Date().toISOString(),
          winner_id: winnerId,
          is_draw: isDraw,
          end_reason: endReason,
          player1_score: outcome.player1Score,
          player2_score: outcome.player2Score,
          player1_rating_after: elo.player1After,
          player2_rating_after: elo.player2After,
        })
        .eq("id", matchId)
        .eq("status", "active")
        .select("*")
        .maybeSingle();

      if (updateErr) {
        throw new Error(
          `Failed to finalize match ${matchId}: ${updateErr.message}`
        );
      }

      if (!updatedMatch) {
        // Another concurrent worker already finalized this match
        this.stopTrackingMatch(matchId);
        const { data: existing } = await this.supabase
          .from("matches")
          .select("*")
          .eq("id", matchId)
          .maybeSingle();
        return (existing as MatchRow | null) ?? null;
      }

      if (p1Profile && p2Profile) {
        await Promise.all([
          this.supabase
            .from("profiles")
            .update({
              rating: elo.player1After,
              wins:
                p1Profile.wins +
                (!isDraw && winnerId === match.player1_id ? 1 : 0),
              losses:
                p1Profile.losses +
                (!isDraw && winnerId === match.player2_id ? 1 : 0),
              draws: p1Profile.draws + (isDraw ? 1 : 0),
            })
            .eq("id", match.player1_id),
          this.supabase
            .from("profiles")
            .update({
              rating: elo.player2After,
              wins:
                p2Profile.wins +
                (!isDraw && winnerId === match.player2_id ? 1 : 0),
              losses:
                p2Profile.losses +
                (!isDraw && winnerId === match.player1_id ? 1 : 0),
              draws: p2Profile.draws + (isDraw ? 1 : 0),
            })
            .eq("id", match.player2_id),
        ]);
      }

      this.stopTrackingMatch(matchId);
      return updatedMatch as MatchRow;
    } finally {
      this.finalizingIds.delete(matchId);
    }
  }

  shutdown(): void {
    for (const matchId of Array.from(this.tracked.keys())) {
      this.stopTrackingMatch(matchId);
    }
  }
}
