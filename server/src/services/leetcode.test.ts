import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  LeetCodeClient,
  LeetCodeRateLimitError,
  RECENT_SOLVE_EXCLUDE_WINDOW_MS,
  filterRecentSubmissionSlugs,
  normalizeLeetCodeHandle,
} from "./leetcode.js";

function createMockFetch(
  responder: (
    query: string,
    variables: Record<string, unknown>
  ) => unknown
): typeof fetch {
  return (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as {
      query: string;
      variables?: Record<string, unknown>;
    };
    const data = responder(body.query, body.variables ?? {});
    return new Response(JSON.stringify({ data }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
}

describe("LeetCodeClient", () => {
  it("fetches user profile bio and returns null for missing users", async () => {
    const client = new LeetCodeClient({
      fetchFn: createMockFetch((_q, vars) => {
        if (vars.username === "missing_user") {
          return { matchedUser: null };
        }
        return {
          matchedUser: {
            username: "lee215",
            profile: { aboutMe: "hello duel-verify-1234abcd" },
          },
        };
      }),
    });

    const found = await client.fetchUserProfile("lee215");
    expect(found).toEqual({
      username: "lee215",
      aboutMe: "hello duel-verify-1234abcd",
    });

    const missing = await client.fetchUserProfile("missing_user");
    expect(missing).toBeNull();
  });

  it("converts submission epoch seconds into milliseconds", async () => {
    const client = new LeetCodeClient({
      fetchFn: createMockFetch(() => ({
        recentAcSubmissionList: [
          {
            id: "999",
            title: "Two Sum",
            titleSlug: "two-sum",
            timestamp: "1700000000",
          },
        ],
      })),
    });

    const subs = await client.fetchRecentAcSubmissions("lee215", 5);
    expect(subs).toEqual([
      {
        id: "999",
        title: "Two Sum",
        titleSlug: "two-sum",
        timestampMs: 1700000000 * 1000,
      },
    ]);
  });

  it("picks 3 distinct free problems excluding paidOnly and excludeSlugs", async () => {
    const client = new LeetCodeClient({
      fetchFn: createMockFetch((_q, vars) => {
        const filters = vars.filters as { difficulty?: string } | undefined;
        const diff = filters?.difficulty ?? "MEDIUM";
        return {
          problemsetQuestionList: {
            total: 4,
            questions: [
              {
                title: "Paid Problem",
                titleSlug: `paid-${diff.toLowerCase()}`,
                difficulty: diff,
                paidOnly: true,
              },
              {
                title: "Excluded Free",
                titleSlug: `excluded-${diff.toLowerCase()}`,
                difficulty: diff,
                paidOnly: false,
              },
              {
                title: "Free 1",
                titleSlug: `free-1-${diff.toLowerCase()}`,
                difficulty: diff,
                paidOnly: false,
              },
              {
                title: "Free 2",
                titleSlug: `free-2-${diff.toLowerCase()}`,
                difficulty: diff,
                paidOnly: false,
              },
              {
                title: "Free 3",
                titleSlug: `free-3-${diff.toLowerCase()}`,
                difficulty: diff,
                paidOnly: false,
              },
            ],
          },
        };
      }),
    });

    const picked = await client.pickDuelProblems(
      ["Medium", "Medium", "Medium"],
      new Set(["excluded-medium"])
    );

    expect(picked).toHaveLength(3);
    const slugs = picked.map((p) => p.title_slug);
    expect(new Set(slugs).size).toBe(3);
    expect(slugs).not.toContain("paid-medium");
    expect(slugs).not.toContain("excluded-medium");
    expect(picked.map((p) => p.slot)).toEqual([1, 2, 3]);
    expect(picked.every((p) => p.points === 250)).toBe(true);
  });

  it("falls back to built-in free catalog if LeetCode is unreachable", async () => {
    const client = new LeetCodeClient({
      fetchFn: (async () => {
        throw new Error("Network unreachable");
      }) as typeof fetch,
    });

    const picked = await client.pickDuelProblems(["Easy", "Medium", "Hard"]);
    expect(picked).toHaveLength(3);
    expect(picked[0].difficulty).toBe("Easy");
    expect(picked[1].difficulty).toBe("Medium");
    expect(picked[2].difficulty).toBe("Hard");
  });

  it("normalizes LeetCode profile URLs and prefixes to plain handles", () => {
    expect(
      normalizeLeetCodeHandle("https://leetcode.com/u/ASIF_HUSSAIN677/")
    ).toBe("ASIF_HUSSAIN677");
    expect(normalizeLeetCodeHandle("lc/lee215")).toBe("lee215");
    expect(normalizeLeetCodeHandle("  lee215  ")).toBe("lee215");
  });

  it("filters accepted submissions to the last 48 hours and deduplicates slugs", () => {
    const nowMs = Date.parse("2026-12-13T12:00:00.000Z");
    const slugs = filterRecentSubmissionSlugs(
      [
        { titleSlug: "two-sum", timestampMs: nowMs - 60_000 },
        { titleSlug: "two-sum", timestampMs: nowMs - 120_000 },
        {
          titleSlug: "exact-boundary",
          timestampMs: nowMs - RECENT_SOLVE_EXCLUDE_WINDOW_MS,
        },
        {
          titleSlug: "too-old",
          timestampMs: nowMs - RECENT_SOLVE_EXCLUDE_WINDOW_MS - 1,
        },
        { titleSlug: "invalid-ts", timestampMs: Number.NaN },
      ],
      nowMs
    );

    expect(slugs).toEqual(["two-sum", "exact-boundary"]);
  });

  it("caches recent AC submissions within TTL and bypasses on forceRefresh", async () => {
    let nowMs = 1_000_000;
    let fetchCount = 0;

    const client = new LeetCodeClient({
      nowFn: () => nowMs,
      sleepFn: async () => {},
      recentAcCacheTtlMs: 5_000,
      minRequestSpacingMs: 0,
      fetchFn: (async () => {
        fetchCount += 1;
        return new Response(
          JSON.stringify({
            data: {
              recentAcSubmissionList: [
                {
                  id: String(fetchCount),
                  title: "Two Sum",
                  titleSlug: "two-sum",
                  timestamp: "1700000000",
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }) as typeof fetch,
    });

    const first = await client.fetchRecentAcSubmissions("lee215", 20);
    expect(fetchCount).toBe(1);
    expect(first[0].id).toBe("1");

    nowMs += 4_000;
    const cached = await client.fetchRecentAcSubmissions("Lee215", 20);
    expect(fetchCount).toBe(1);
    expect(cached[0].id).toBe("1");

    const forced = await client.fetchRecentAcSubmissions("lee215", 20, {
      forceRefresh: true,
    });
    expect(fetchCount).toBe(2);
    expect(forced[0].id).toBe("2");

    nowMs += 5_000;
    const expired = await client.fetchRecentAcSubmissions("lee215", 20);
    expect(fetchCount).toBe(3);
    expect(expired[0].id).toBe("3");
  });

  it("deduplicates concurrent in-flight recent AC requests for the same handle", async () => {
    let fetchCount = 0;
    let releaseFetch!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFetch = resolve;
    });

    const client = new LeetCodeClient({
      sleepFn: async () => {},
      recentAcCacheTtlMs: 5_000,
      minRequestSpacingMs: 0,
      fetchFn: (async () => {
        fetchCount += 1;
        await gate;
        return new Response(
          JSON.stringify({
            data: {
              recentAcSubmissionList: [
                {
                  id: "101",
                  title: "Two Sum",
                  titleSlug: "two-sum",
                  timestamp: "1700000000",
                },
                {
                  id: "102",
                  title: "3Sum",
                  titleSlug: "3sum",
                  timestamp: "1700000100",
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }) as typeof fetch,
    });

    const p1 = client.fetchRecentAcSubmissions("alice", 20);
    const p2 = client.fetchRecentAcSubmissions("Alice", 1);

    releaseFetch();
    const [res1, res2] = await Promise.all([p1, p2]);

    expect(fetchCount).toBe(1);
    expect(res1).toHaveLength(2);
    expect(res2).toHaveLength(1);
  });

  it("paces outgoing requests with maxConcurrent and minRequestSpacingMs", async () => {
    let active = 0;
    let maxObservedConcurrent = 0;
    const sleepCalls: number[] = [];

    const client = new LeetCodeClient({
      nowFn: () => 10_000,
      sleepFn: async (ms) => {
        sleepCalls.push(ms);
      },
      recentAcCacheTtlMs: 0,
      maxConcurrent: 2,
      minRequestSpacingMs: 200,
      fetchFn: (async () => {
        active += 1;
        maxObservedConcurrent = Math.max(maxObservedConcurrent, active);
        await Promise.resolve();
        active -= 1;
        return new Response(
          JSON.stringify({ data: { recentAcSubmissionList: [] } }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }) as typeof fetch,
    });

    await Promise.all([
      client.fetchRecentAcSubmissions("u1", 5),
      client.fetchRecentAcSubmissions("u2", 5),
      client.fetchRecentAcSubmissions("u3", 5),
    ]);

    expect(maxObservedConcurrent).toBeLessThanOrEqual(2);
    expect(sleepCalls).toEqual([200, 400]);
  });

  it("backs off exponentially on 429 and resets after a subsequent 200", async () => {
    let nowMs = 50_000;
    let fetchCount = 0;
    const statuses = [429, 429, 200];

    const client = new LeetCodeClient({
      nowFn: () => nowMs,
      sleepFn: async () => {},
      recentAcCacheTtlMs: 0,
      minRequestSpacingMs: 0,
      backoffBaseMs: 15_000,
      backoffMaxMs: 60_000,
      fetchFn: (async () => {
        const status = statuses[fetchCount] ?? 200;
        fetchCount += 1;
        if (status === 429) {
          return new Response("Too Many Requests", { status: 429 });
        }
        return new Response(
          JSON.stringify({ data: { recentAcSubmissionList: [] } }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }) as typeof fetch,
    });

    await expect(client.fetchRecentAcSubmissions("alice")).rejects.toBeInstanceOf(
      LeetCodeRateLimitError
    );
    expect(fetchCount).toBe(1);
    expect(client.getRateLimitStatus().inBackoff).toBe(true);

    // Still inside 15s cooldown: short-circuits without hitting fetchFn
    nowMs += 5_000;
    await expect(client.fetchRecentAcSubmissions("bob")).rejects.toMatchObject({
      name: "LeetCodeRateLimitError",
      retryAfterMs: 10_000,
    });
    expect(fetchCount).toBe(1);

    // Cooldown elapsed; second 429 doubles backoff to 30s
    nowMs += 10_000;
    await expect(client.fetchRecentAcSubmissions("alice")).rejects.toMatchObject({
      name: "LeetCodeRateLimitError",
      retryAfterMs: 30_000,
    });
    expect(fetchCount).toBe(2);

    // After 30s cooldown, 200 clears backoff
    nowMs += 30_000;
    const res = await client.fetchRecentAcSubmissions("alice");
    expect(res).toEqual([]);
    expect(fetchCount).toBe(3);
    expect(client.getRateLimitStatus().inBackoff).toBe(false);
  });

  it("batches multiple usernames into 1 aliased GraphQL request and caches results", async () => {
    let fetchCount = 0;

    const client = new LeetCodeClient({
      sleepFn: async () => {},
      recentAcCacheTtlMs: 5_000,
      minRequestSpacingMs: 0,
      fetchFn: (async () => {
        fetchCount += 1;
        return new Response(
          JSON.stringify({
            data: {
              u0: [
                {
                  id: "10",
                  title: "Two Sum",
                  titleSlug: "two-sum",
                  timestamp: "1700000000",
                },
              ],
              u1: [
                {
                  id: "20",
                  title: "3Sum",
                  titleSlug: "3sum",
                  timestamp: "1700000100",
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }) as typeof fetch,
    });

    const batch = await client.fetchRecentAcSubmissionsBatch(
      ["Alice", "bob", "alice"],
      20
    );
    expect(fetchCount).toBe(1);
    expect(batch.get("alice")?.[0].titleSlug).toBe("two-sum");
    expect(batch.get("bob")?.[0].titleSlug).toBe("3sum");

    // Subsequent individual lookup hits the populated cache (0 new calls)
    const aliceCached = await client.fetchRecentAcSubmissions("alice", 20);
    expect(fetchCount).toBe(1);
    expect(aliceCached[0].titleSlug).toBe("two-sum");
  });

  it("falls back to single-user queries if batched GraphQL query errors", async () => {
    let fetchCount = 0;

    const client = new LeetCodeClient({
      sleepFn: async () => {},
      recentAcCacheTtlMs: 0,
      minRequestSpacingMs: 0,
      fetchFn: (async (_input, init) => {
        fetchCount += 1;
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          query: string;
          variables?: Record<string, unknown>;
        };
        if (body.query.includes("u0:")) {
          return new Response("Bad Request", { status: 400 });
        }
        return new Response(
          JSON.stringify({
            data: {
              recentAcSubmissionList: [
                {
                  id: "1",
                  title: "Two Sum",
                  titleSlug: `slug-${body.variables?.username}`,
                  timestamp: "1700000000",
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }) as typeof fetch,
    });

    const res = await client.fetchRecentAcSubmissionsBatch(["alice", "bob"], 20);
    expect(fetchCount).toBe(3);
    expect(res.get("alice")?.[0].titleSlug).toBe("slug-alice");
    expect(res.get("bob")?.[0].titleSlug).toBe("slug-bob");
  });

  it("persists 24h catalog to disk and restores it on restart with 0 network calls", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "codeduel-cat-"));
    const cacheFile = path.join(tmpDir, "catalog.json");

    try {
      let firstFetchCalls = 0;
      const firstClient = new LeetCodeClient({
        catalogCachePath: cacheFile,
        sleepFn: async () => {},
        minRequestSpacingMs: 0,
        fetchFn: createMockFetch((_q, vars) => {
          firstFetchCalls += 1;
          const diff =
            (vars.filters as { difficulty?: string } | undefined)?.difficulty ??
            "EASY";
          return {
            problemsetQuestionList: {
              total: 3,
              questions: [1, 2, 3].map((n) => ({
                title: `${diff} ${n}`,
                titleSlug: `${diff.toLowerCase()}-${n}`,
                difficulty: diff,
                paidOnly: false,
              })),
            },
          };
        }),
      });

      await firstClient.ensureCatalogLoaded();
      expect(firstFetchCalls).toBe(3);

      let secondFetchCalls = 0;
      const secondClient = new LeetCodeClient({
        catalogCachePath: cacheFile,
        sleepFn: async () => {},
        minRequestSpacingMs: 0,
        fetchFn: (async () => {
          secondFetchCalls += 1;
          throw new Error("Should not hit network when disk cache is warm");
        }) as typeof fetch,
      });

      await secondClient.ensureCatalogLoaded();
      expect(secondFetchCalls).toBe(0);
      expect(secondClient.getCatalogCounts()).toEqual({
        Easy: 3,
        Medium: 3,
        Hard: 3,
      });
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
