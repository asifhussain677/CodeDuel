import type { SupabaseClient } from "@supabase/supabase-js";
import type { LeetCodeClient } from "./leetcode.js";
import type { MatchManager } from "./matchManager.js";
import { MatchSpawnError, spawnDuelMatch } from "./matchSpawner.js";
import type { Difficulty, MatchRow, ProfileRow } from "../types.js";

export type MatchmakingPreset = "standard" | "blitz" | "grinder";

export const MATCHMAKING_PRESETS: Record<
  MatchmakingPreset,
  {
    difficulties: [Difficulty, Difficulty, Difficulty];
    durationMinutes: number;
  }
> = {
  standard: {
    difficulties: ["Easy", "Medium", "Hard"],
    durationMinutes: 45,
  },
  blitz: {
    difficulties: ["Easy", "Easy", "Easy"],
    durationMinutes: 15,
  },
  grinder: {
    difficulties: ["Medium", "Medium", "Hard"],
    durationMinutes: 45,
  },
};

export function getAllowedEloGap(waitMs: number): number {
  if (waitMs < 20_000) return 200;
  if (waitMs < 45_000) return 400;
  return Number.POSITIVE_INFINITY;
}

export class MatchmakingHttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly extra?: Record<string, unknown>
  ) {
    super(message);
    this.name = "MatchmakingHttpError";
  }
}

export interface QueuedCounts {
  standard: number;
  blitz: number;
  grinder: number;
  total: number;
}

export type MatchmakingStatusResponse =
  | {
      status: "idle";
      queuedByPreset: QueuedCounts;
    }
  | {
      status: "queued";
      preset: MatchmakingPreset;
      waitMs: number;
      queuedByPreset: QueuedCounts;
    }
  | {
      status: "matched";
      matchId: string;
      opponentUsername: string;
      preset: MatchmakingPreset;
    };

interface QueueEntry {
  profile: ProfileRow;
  preset: MatchmakingPreset;
  joinedAt: number;
  lastSeenAt: number;
}

interface RecentMatchRecord {
  matchId: string;
  opponentUsername: string;
  preset: MatchmakingPreset;
  createdAt: number;
}

type SpawnMatchFn = typeof spawnDuelMatch;

export class MatchmakingQueue {
  private readonly queue = new Map<string, QueueEntry>();
  private readonly recentMatches = new Map<string, RecentMatchRecord>();
  private pairingLock: Promise<void> = Promise.resolve();

  private readonly supabase: SupabaseClient;
  private readonly leetcode: LeetCodeClient;
  private readonly matchManager: MatchManager;
  private readonly maxActiveDuels: number;
  private readonly nowFn: () => number;
  private readonly staleTtlMs: number;
  private readonly matchResultTtlMs: number;
  private readonly spawnFn: SpawnMatchFn;

  constructor({
    supabase,
    leetcode,
    matchManager,
    maxActiveDuels = 20,
    nowFn = () => Date.now(),
    staleTtlMs = 25_000,
    matchResultTtlMs = 60_000,
    spawnFn = spawnDuelMatch,
  }: {
    supabase: SupabaseClient;
    leetcode: LeetCodeClient;
    matchManager: MatchManager;
    maxActiveDuels?: number;
    nowFn?: () => number;
    staleTtlMs?: number;
    matchResultTtlMs?: number;
    spawnFn?: SpawnMatchFn;
  }) {
    this.supabase = supabase;
    this.leetcode = leetcode;
    this.matchManager = matchManager;
    this.maxActiveDuels = maxActiveDuels;
    this.nowFn = nowFn;
    this.staleTtlMs = staleTtlMs;
    this.matchResultTtlMs = matchResultTtlMs;
    this.spawnFn = spawnFn;
  }

  private prune(): void {
    const now = this.nowFn();
    for (const [userId, entry] of this.queue) {
      if (now - entry.lastSeenAt > this.staleTtlMs) {
        this.queue.delete(userId);
      }
    }
    for (const [userId, record] of this.recentMatches) {
      if (now - record.createdAt > this.matchResultTtlMs) {
        this.recentMatches.delete(userId);
      }
    }
  }

  getQueuedCounts(): QueuedCounts {
    this.prune();
    let standard = 0;
    let blitz = 0;
    let grinder = 0;
    for (const entry of this.queue.values()) {
      if (entry.preset === "standard") standard += 1;
      else if (entry.preset === "blitz") blitz += 1;
      else if (entry.preset === "grinder") grinder += 1;
    }
    return {
      standard,
      blitz,
      grinder,
      total: standard + blitz + grinder,
    };
  }

  private withPairingLock<T>(fn: () => Promise<T>): Promise<T> {
    const prev = this.pairingLock;
    let release!: () => void;
    this.pairingLock = new Promise<void>((resolve) => {
      release = resolve;
    });
    return prev.then(fn).finally(() => release());
  }

  private async tryPair(preset: MatchmakingPreset): Promise<void> {
    await this.withPairingLock(async () => {
      this.prune();
      const now = this.nowFn();
      const candidates = Array.from(this.queue.values()).filter(
        (entry) => entry.preset === preset
      );
      if (candidates.length < 2) {
        return;
      }

      let bestPair: [QueueEntry, QueueEntry] | null = null;
      let bestEloDiff = Number.POSITIVE_INFINITY;
      let bestCombinedWait = -1;

      for (let i = 0; i < candidates.length; i += 1) {
        for (let j = i + 1; j < candidates.length; j += 1) {
          const a = candidates[i];
          const b = candidates[j];
          const gapA = getAllowedEloGap(now - a.joinedAt);
          const gapB = getAllowedEloGap(now - b.joinedAt);
          const allowedGap = Math.max(gapA, gapB);
          const diff = Math.abs(a.profile.rating - b.profile.rating);
          if (diff <= allowedGap) {
            const combinedWait = now - a.joinedAt + (now - b.joinedAt);
            if (
              diff < bestEloDiff ||
              (diff === bestEloDiff && combinedWait > bestCombinedWait)
            ) {
              bestEloDiff = diff;
              bestCombinedWait = combinedWait;
              bestPair = [a, b];
            }
          }
        }
      }

      if (!bestPair) {
        return;
      }

      const [first, second] = bestPair;
      this.queue.delete(first.profile.id);
      this.queue.delete(second.profile.id);

      const presetConfig = MATCHMAKING_PRESETS[preset];
      let createdMatch: MatchRow;
      try {
        createdMatch = await this.spawnFn({
          supabase: this.supabase,
          leetcode: this.leetcode,
          matchManager: this.matchManager,
          player1: first.profile,
          player2: second.profile,
          difficulties: presetConfig.difficulties,
          durationMinutes: presetConfig.durationMinutes,
          maxActiveDuels: this.maxActiveDuels,
        });
      } catch (err) {
        // Re-queue if transient non-conflict error so neither player is silently dropped
        if (err instanceof MatchSpawnError && err.statusCode === 503) {
          this.queue.set(first.profile.id, first);
          this.queue.set(second.profile.id, second);
        }
        throw err;
      }

      const createdAt = this.nowFn();
      this.recentMatches.set(first.profile.id, {
        matchId: createdMatch.id,
        opponentUsername: second.profile.username,
        preset,
        createdAt,
      });
      this.recentMatches.set(second.profile.id, {
        matchId: createdMatch.id,
        opponentUsername: first.profile.username,
        preset,
        createdAt,
      });
    });
  }

  async join(
    userId: string,
    preset: MatchmakingPreset
  ): Promise<MatchmakingStatusResponse> {
    this.prune();
    this.recentMatches.delete(userId);

    const [{ data: profileData }, { data: activeMatches }] = await Promise.all([
      this.supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
      this.supabase
        .from("matches")
        .select("id")
        .eq("status", "active")
        .or(`player1_id.eq.${userId},player2_id.eq.${userId}`)
        .limit(1),
    ]);

    const profile = profileData as ProfileRow | null;
    if (
      !profile ||
      !profile.leetcode_verified ||
      !profile.leetcode_username
    ) {
      throw new MatchmakingHttpError(
        400,
        "Verify your LeetCode handle in Profile before joining Quick Match"
      );
    }

    if (activeMatches && activeMatches.length > 0) {
      throw new MatchmakingHttpError(
        409,
        "You already have an active duel in progress",
        { matchId: (activeMatches[0] as { id: string }).id }
      );
    }

    const now = this.nowFn();
    const existing = this.queue.get(userId);
    const joinedAt = existing && existing.preset === preset ? existing.joinedAt : now;

    this.queue.set(userId, {
      profile,
      preset,
      joinedAt,
      lastSeenAt: now,
    });

    await this.tryPair(preset);

    const matched = this.recentMatches.get(userId);
    if (matched) {
      this.recentMatches.delete(userId);
      return {
        status: "matched",
        matchId: matched.matchId,
        opponentUsername: matched.opponentUsername,
        preset: matched.preset,
      };
    }

    const updated = this.queue.get(userId);
    return {
      status: "queued",
      preset,
      waitMs: updated ? Math.max(0, this.nowFn() - updated.joinedAt) : 0,
      queuedByPreset: this.getQueuedCounts(),
    };
  }

  async getStatus(userId: string): Promise<MatchmakingStatusResponse> {
    this.prune();

    const matched = this.recentMatches.get(userId);
    if (matched) {
      this.recentMatches.delete(userId);
      const isActive =
        typeof this.matchManager.isTrackingMatch === "function"
          ? this.matchManager.isTrackingMatch(matched.matchId)
          : true;
      if (isActive) {
        return {
          status: "matched",
          matchId: matched.matchId,
          opponentUsername: matched.opponentUsername,
          preset: matched.preset,
        };
      }
      return {
        status: "idle",
        queuedByPreset: this.getQueuedCounts(),
      };
    }

    const entry = this.queue.get(userId);
    if (!entry) {
      return {
        status: "idle",
        queuedByPreset: this.getQueuedCounts(),
      };
    }

    entry.lastSeenAt = this.nowFn();
    try {
      await this.tryPair(entry.preset);
    } catch {
      // Surface queued state cleanly even if a transient pairing error occurs
    }

    const afterMatch = this.recentMatches.get(userId);
    if (afterMatch) {
      this.recentMatches.delete(userId);
      const isActive =
        typeof this.matchManager.isTrackingMatch === "function"
          ? this.matchManager.isTrackingMatch(afterMatch.matchId)
          : true;
      if (isActive) {
        return {
          status: "matched",
          matchId: afterMatch.matchId,
          opponentUsername: afterMatch.opponentUsername,
          preset: afterMatch.preset,
        };
      }
      return {
        status: "idle",
        queuedByPreset: this.getQueuedCounts(),
      };
    }

    const current = this.queue.get(userId);
    if (!current) {
      return {
        status: "idle",
        queuedByPreset: this.getQueuedCounts(),
      };
    }

    return {
      status: "queued",
      preset: current.preset,
      waitMs: Math.max(0, this.nowFn() - current.joinedAt),
      queuedByPreset: this.getQueuedCounts(),
    };
  }

  leave(userId: string): MatchmakingStatusResponse {
    this.queue.delete(userId);
    this.recentMatches.delete(userId);
    return {
      status: "idle",
      queuedByPreset: this.getQueuedCounts(),
    };
  }
}
