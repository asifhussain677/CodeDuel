import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { LeetCodeClient } from "./leetcode.js";
import type { MatchManager } from "./matchManager.js";
import { MatchmakingQueue, getAllowedEloGap } from "./matchmaking.js";
import type { MatchRow, ProfileRow } from "../types.js";

function makeProfile(id: string, username: string, rating: number): ProfileRow {
  return {
    id,
    username,
    avatar_url: null,
    bio: "",
    leetcode_username: username,
    leetcode_verified: true,
    rating,
    wins: 0,
    losses: 0,
    draws: 0,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

function makeMockSupabase(profilesById: Record<string, ProfileRow>): SupabaseClient {
  return {
    from(table: string) {
      if (table === "profiles") {
        return {
          select() {
            return {
              eq(_col: string, val: string) {
                return {
                  async maybeSingle() {
                    return { data: profilesById[val] ?? null, error: null };
                  },
                };
              },
            };
          },
        };
      }
      if (table === "matches") {
        return {
          select() {
            return {
              eq() {
                return {
                  or() {
                    return {
                      async limit() {
                        return { data: [], error: null };
                      },
                    };
                  },
                };
              },
            };
          },
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  } as unknown as SupabaseClient;
}

describe("getAllowedEloGap", () => {
  it("widens Elo range at 20s and 45s", () => {
    expect(getAllowedEloGap(0)).toBe(200);
    expect(getAllowedEloGap(19_999)).toBe(200);
    expect(getAllowedEloGap(20_000)).toBe(400);
    expect(getAllowedEloGap(44_999)).toBe(400);
    expect(getAllowedEloGap(45_000)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("MatchmakingQueue", () => {
  it("pairs two verified players within Elo gap and notifies both", async () => {
    let now = 1_000_000;
    const p1 = makeProfile("u1", "alice", 1200);
    const p2 = makeProfile("u2", "bob", 1350);
    const supabase = makeMockSupabase({ u1: p1, u2: p2 });

    const spawnFn = vi.fn(async ({ player1, player2 }) => {
      return {
        id: "match-123",
        challenge_id: null,
        player1_id: player1.id,
        player2_id: player2.id,
        problems: [],
        duration_minutes: 45,
        status: "active",
        started_at: new Date(now).toISOString(),
        ends_at: new Date(now + 45 * 60_000).toISOString(),
        ended_at: null,
        winner_id: null,
        is_draw: false,
        end_reason: null,
        player1_score: 0,
        player2_score: 0,
        player1_rating_before: player1.rating,
        player2_rating_before: player2.rating,
        player1_rating_after: null,
        player2_rating_after: null,
        created_at: new Date(now).toISOString(),
        updated_at: new Date(now).toISOString(),
      } satisfies MatchRow;
    });

    const queue = new MatchmakingQueue({
      supabase,
      leetcode: {} as unknown as LeetCodeClient,
      matchManager: {} as unknown as MatchManager,
      nowFn: () => now,
      spawnFn,
    });

    const res1 = await queue.join("u1", "standard");
    expect(res1.status).toBe("queued");

    const res2 = await queue.join("u2", "standard");
    expect(res2).toEqual({
      status: "matched",
      matchId: "match-123",
      opponentUsername: "alice",
      preset: "standard",
    });

    const status1 = await queue.getStatus("u1");
    expect(status1).toEqual({
      status: "matched",
      matchId: "match-123",
      opponentUsername: "bob",
      preset: "standard",
    });
    expect(spawnFn).toHaveBeenCalledTimes(1);
  });

  it("holds distant Elo players apart until wait window widens", async () => {
    let now = 1_000_000;
    const p1 = makeProfile("u1", "alice", 1100);
    const p2 = makeProfile("u2", "gm", 1450); // diff = 350 (> 200 initial, <= 400 after 20s)
    const supabase = makeMockSupabase({ u1: p1, u2: p2 });

    const spawnFn = vi.fn(async ({ player1, player2 }) => {
      return {
        id: "match-wide",
        challenge_id: null,
        player1_id: player1.id,
        player2_id: player2.id,
        problems: [],
        duration_minutes: 15,
        status: "active",
        started_at: new Date(now).toISOString(),
        ends_at: new Date(now + 15 * 60_000).toISOString(),
        ended_at: null,
        winner_id: null,
        is_draw: false,
        end_reason: null,
        player1_score: 0,
        player2_score: 0,
        player1_rating_before: player1.rating,
        player2_rating_before: player2.rating,
        player1_rating_after: null,
        player2_rating_after: null,
        created_at: new Date(now).toISOString(),
        updated_at: new Date(now).toISOString(),
      } satisfies MatchRow;
    });

    const queue = new MatchmakingQueue({
      supabase,
      leetcode: {} as unknown as LeetCodeClient,
      matchManager: {} as unknown as MatchManager,
      nowFn: () => now,
      staleTtlMs: 30_000,
      spawnFn,
    });

    await queue.join("u1", "blitz");
    const join2 = await queue.join("u2", "blitz");
    expect(join2.status).toBe("queued");
    expect(spawnFn).not.toHaveBeenCalled();

    // Advance 21s (within 30s stale TTL, above 20s threshold where allowed gap becomes 400)
    now += 21_000;
    const status1 = await queue.getStatus("u1");
    expect(status1).toEqual({
      status: "matched",
      matchId: "match-wide",
      opponentUsername: "gm",
      preset: "blitz",
    });
    expect(spawnFn).toHaveBeenCalledTimes(1);
  });

  it("evicts stale entries and handles explicit leave", async () => {
    let now = 1_000_000;
    const p1 = makeProfile("u1", "alice", 1200);
    const p2 = makeProfile("u2", "bob", 1200);
    const supabase = makeMockSupabase({ u1: p1, u2: p2 });

    const queue = new MatchmakingQueue({
      supabase,
      leetcode: {} as unknown as LeetCodeClient,
      matchManager: {} as unknown as MatchManager,
      nowFn: () => now,
      staleTtlMs: 10_000,
    });

    await queue.join("u1", "grinder");
    expect(queue.getQueuedCounts().grinder).toBe(1);

    now += 15_000;
    expect(queue.getQueuedCounts().grinder).toBe(0);

    await queue.join("u2", "grinder");
    expect(queue.getQueuedCounts().grinder).toBe(1);
    const left = queue.leave("u2");
    expect(left.status).toBe("idle");
    expect(queue.getQueuedCounts().total).toBe(0);
  });

  it("consumes matched status once and ignores completed matches", async () => {
    const now = 1_000_000;
    const p1 = makeProfile("u1", "alice", 1200);
    const p2 = makeProfile("u2", "bob", 1210);
    const supabase = makeMockSupabase({ u1: p1, u2: p2 });

    let tracked = true;
    const matchManager = {
      isTrackingMatch: vi.fn(() => tracked),
    } as unknown as MatchManager;

    const spawnFn = vi.fn(async ({ player1, player2 }) => {
      return {
        id: "match-once",
        challenge_id: null,
        player1_id: player1.id,
        player2_id: player2.id,
        problems: [],
        duration_minutes: 45,
        status: "active",
        started_at: new Date(now).toISOString(),
        ends_at: new Date(now + 45 * 60_000).toISOString(),
        ended_at: null,
        winner_id: null,
        is_draw: false,
        end_reason: null,
        player1_score: 0,
        player2_score: 0,
        player1_rating_before: player1.rating,
        player2_rating_before: player2.rating,
        player1_rating_after: null,
        player2_rating_after: null,
        created_at: new Date(now).toISOString(),
        updated_at: new Date(now).toISOString(),
      } satisfies MatchRow;
    });

    const queue = new MatchmakingQueue({
      supabase,
      leetcode: {} as unknown as LeetCodeClient,
      matchManager,
      nowFn: () => now,
      spawnFn,
    });

    await queue.join("u1", "standard");
    const res2 = await queue.join("u2", "standard");
    expect(res2.status).toBe("matched");

    // Second player's match state was already returned by join(), so status is now idle
    const afterJoin2 = await queue.getStatus("u2");
    expect(afterJoin2.status).toBe("idle");

    // If match finished before u1 checks status, u1 receives idle instead of redirecting back
    tracked = false;
    const afterEnd1 = await queue.getStatus("u1");
    expect(afterEnd1.status).toBe("idle");
  });
});
