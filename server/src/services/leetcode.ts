import fs from "node:fs/promises";
import path from "node:path";
import type {
  Difficulty,
  LeetCodeCatalogProblem,
  LeetCodeSubmission,
  MatchProblem,
} from "../types.js";
import { DIFFICULTY_POINTS } from "./elo.js";

export const RECENT_SOLVE_EXCLUDE_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;

export function filterRecentSubmissionSlugs(
  submissions: ReadonlyArray<Pick<LeetCodeSubmission, "titleSlug" | "timestampMs">>,
  nowMs: number = Date.now(),
  windowMs: number = RECENT_SOLVE_EXCLUDE_WINDOW_MS
): string[] {
  const cutoffMs = nowMs - windowMs;
  const slugs = new Set<string>();
  for (const sub of submissions) {
    if (
      sub.titleSlug &&
      Number.isFinite(sub.timestampMs) &&
      sub.timestampMs >= cutoffMs
    ) {
      slugs.add(sub.titleSlug);
    }
  }
  return Array.from(slugs);
}

export function normalizeLeetCodeHandle(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  const urlMatch = trimmed.match(
    /^(?:https?:\/\/)?(?:www\.)?leetcode\.com\/(?:u\/)?([^/?#]+)/i
  );
  if (urlMatch?.[1]) {
    return urlMatch[1].trim();
  }

  return trimmed.replace(/^lc\//i, "").trim();
}

const LEETCODE_GRAPHQL_URL = "https://leetcode.com/graphql";
const DEFAULT_HEADERS = {
  "Content-Type": "application/json",
  Referer: "https://leetcode.com",
  "User-Agent": "Mozilla/5.0",
};

const FALLBACK_CATALOG: Record<Difficulty, LeetCodeCatalogProblem[]> = {
  Easy: [
    { title: "Two Sum", titleSlug: "two-sum", difficulty: "Easy" },
    { title: "Valid Parentheses", titleSlug: "valid-parentheses", difficulty: "Easy" },
    { title: "Merge Two Sorted Lists", titleSlug: "merge-two-sorted-lists", difficulty: "Easy" },
    { title: "Best Time to Buy and Sell Stock", titleSlug: "best-time-to-buy-and-sell-stock", difficulty: "Easy" },
    { title: "Valid Anagram", titleSlug: "valid-anagram", difficulty: "Easy" },
    { title: "Binary Search", titleSlug: "binary-search", difficulty: "Easy" },
  ],
  Medium: [
    { title: "Add Two Numbers", titleSlug: "add-two-numbers", difficulty: "Medium" },
    { title: "Longest Substring Without Repeating Characters", titleSlug: "longest-substring-without-repeating-characters", difficulty: "Medium" },
    { title: "3Sum", titleSlug: "3sum", difficulty: "Medium" },
    { title: "Group Anagrams", titleSlug: "group-anagrams", difficulty: "Medium" },
    { title: "LRU Cache", titleSlug: "lru-cache", difficulty: "Medium" },
    { title: "Course Schedule", titleSlug: "course-schedule", difficulty: "Medium" },
  ],
  Hard: [
    { title: "Median of Two Sorted Arrays", titleSlug: "median-of-two-sorted-arrays", difficulty: "Hard" },
    { title: "Merge k Sorted Lists", titleSlug: "merge-k-sorted-lists", difficulty: "Hard" },
    { title: "Trapping Rain Water", titleSlug: "trapping-rain-water", difficulty: "Hard" },
    { title: "Word Ladder", titleSlug: "word-ladder", difficulty: "Hard" },
    { title: "Minimum Window Substring", titleSlug: "minimum-window-substring", difficulty: "Hard" },
    { title: "Serialize and Deserialize Binary Tree", titleSlug: "serialize-and-deserialize-binary-tree", difficulty: "Hard" },
  ],
};

const USER_PROFILE_QUERY = `
  query($username: String!) {
    matchedUser(username: $username) {
      username
      profile {
        aboutMe
      }
    }
  }
`;

const RECENT_AC_QUERY = `
  query($username: String!, $limit: Int!) {
    recentAcSubmissionList(username: $username, limit: $limit) {
      id
      title
      titleSlug
      timestamp
    }
  }
`;

const QUESTION_LIST_QUERY = `
  query($categorySlug: String, $limit: Int, $skip: Int, $filters: QuestionListFilterInput) {
    problemsetQuestionList: questionList(categorySlug: $categorySlug, limit: $limit, skip: $skip, filters: $filters) {
      total: totalNum
      questions: data {
        title
        titleSlug
        difficulty
        paidOnly: isPaidOnly
      }
    }
  }
`;

interface GraphQLResponse<T> {
  data?: T;
  errors?: Array<{ message: string }>;
}

export class LeetCodeRateLimitError extends Error {
  constructor(
    public readonly retryAfterMs: number,
    public readonly statusCode?: number
  ) {
    super(
      `LeetCode rate limit active (retry in ${Math.max(
        1,
        Math.ceil(retryAfterMs / 1000)
      )}s)`
    );
    this.name = "LeetCodeRateLimitError";
  }
}

export interface LeetCodeClientOptions {
  fetchFn?: typeof fetch;
  cacheTtlMs?: number;
  catalogCachePath?: string;
  recentAcCacheTtlMs?: number;
  maxCacheEntries?: number;
  maxConcurrent?: number;
  minRequestSpacingMs?: number;
  backoffBaseMs?: number;
  backoffMaxMs?: number;
  nowFn?: () => number;
  sleepFn?: (ms: number) => Promise<void>;
}

interface RecentAcCacheEntry {
  submissions: LeetCodeSubmission[];
  fetchedAt: number;
  limit: number;
}

interface InFlightRecentAc {
  limit: number;
  promise: Promise<LeetCodeSubmission[]>;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cloneFallbackCatalog(): Record<Difficulty, LeetCodeCatalogProblem[]> {
  return {
    Easy: [...FALLBACK_CATALOG.Easy],
    Medium: [...FALLBACK_CATALOG.Medium],
    Hard: [...FALLBACK_CATALOG.Hard],
  };
}

export class LeetCodeClient {
  private readonly fetchFn: typeof fetch;
  private readonly cacheTtlMs: number;
  private readonly catalogCachePath?: string;
  private readonly recentAcCacheTtlMs: number;
  private readonly maxCacheEntries: number;
  private readonly maxConcurrent: number;
  private readonly minRequestSpacingMs: number;
  private readonly backoffBaseMs: number;
  private readonly backoffMaxMs: number;
  private readonly nowFn: () => number;
  private readonly sleepFn: (ms: number) => Promise<void>;

  private catalog: Record<Difficulty, LeetCodeCatalogProblem[]> =
    cloneFallbackCatalog();
  private lastFetchedAt = 0;
  private refreshPromise: Promise<
    Record<Difficulty, LeetCodeCatalogProblem[]>
  > | null = null;

  private readonly recentAcCache = new Map<string, RecentAcCacheEntry>();
  private readonly inFlightRecentAc = new Map<string, InFlightRecentAc>();

  private activeRequests = 0;
  private readonly pendingQueue: Array<() => void> = [];
  private lastRequestStartedAt = Number.NEGATIVE_INFINITY;
  private backoffUntilMs = 0;
  private consecutiveRateLimits = 0;

  constructor(options?: LeetCodeClientOptions) {
    this.fetchFn = options?.fetchFn ?? fetch;
    this.cacheTtlMs = options?.cacheTtlMs ?? 24 * 60 * 60 * 1000;
    this.catalogCachePath = options?.catalogCachePath;
    this.recentAcCacheTtlMs = options?.recentAcCacheTtlMs ?? 5000;
    this.maxCacheEntries = Math.max(1, options?.maxCacheEntries ?? 500);
    this.maxConcurrent = Math.max(1, options?.maxConcurrent ?? 2);
    this.minRequestSpacingMs = Math.max(0, options?.minRequestSpacingMs ?? 200);
    this.backoffBaseMs = Math.max(1000, options?.backoffBaseMs ?? 15_000);
    this.backoffMaxMs = Math.max(
      this.backoffBaseMs,
      options?.backoffMaxMs ?? 60_000
    );
    this.nowFn = options?.nowFn ?? Date.now;
    this.sleepFn = options?.sleepFn ?? defaultSleep;
  }

  getRateLimitStatus(): {
    inBackoff: boolean;
    retryAfterMs: number;
    cachedUsers: number;
  } {
    const retryAfterMs = Math.max(0, this.backoffUntilMs - this.nowFn());
    return {
      inBackoff: retryAfterMs > 0,
      retryAfterMs,
      cachedUsers: this.recentAcCache.size,
    };
  }

  private async scheduleRequest<T>(fn: () => Promise<T>): Promise<T> {
    if (this.activeRequests >= this.maxConcurrent) {
      await new Promise<void>((resolve) => {
        this.pendingQueue.push(resolve);
      });
    }

    this.activeRequests += 1;
    try {
      const preWaitBackoff = this.backoffUntilMs - this.nowFn();
      if (preWaitBackoff > 0) {
        throw new LeetCodeRateLimitError(preWaitBackoff);
      }

      if (this.minRequestSpacingMs > 0) {
        const now = this.nowFn();
        const scheduledStart = Math.max(
          now,
          this.lastRequestStartedAt + this.minRequestSpacingMs
        );
        this.lastRequestStartedAt = scheduledStart;
        const waitMs = scheduledStart - now;
        if (waitMs > 0) {
          await this.sleepFn(waitMs);
        }

        const postWaitBackoff = this.backoffUntilMs - this.nowFn();
        if (postWaitBackoff > 0) {
          throw new LeetCodeRateLimitError(postWaitBackoff);
        }
      }

      return await fn();
    } finally {
      this.activeRequests -= 1;
      const next = this.pendingQueue.shift();
      if (next) {
        next();
      }
    }
  }

  private async queryGraphQL<T>(
    query: string,
    variables: Record<string, unknown>
  ): Promise<T> {
    const preBackoff = this.backoffUntilMs - this.nowFn();
    if (preBackoff > 0) {
      throw new LeetCodeRateLimitError(preBackoff);
    }

    const response = await this.scheduleRequest(() =>
      this.fetchFn(LEETCODE_GRAPHQL_URL, {
        method: "POST",
        headers: DEFAULT_HEADERS,
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(10_000),
      })
    );

    if (response.status === 429 || response.status === 403) {
      this.consecutiveRateLimits += 1;
      const retryAfterHeader = response.headers.get("retry-after");
      const parsedSeconds = retryAfterHeader
        ? Number(retryAfterHeader)
        : Number.NaN;
      const headerMs =
        Number.isFinite(parsedSeconds) && parsedSeconds > 0
          ? Math.ceil(parsedSeconds * 1000)
          : 0;
      const expMs = Math.min(
        this.backoffMaxMs,
        this.backoffBaseMs * 2 ** (this.consecutiveRateLimits - 1)
      );
      const delayMs = Math.min(this.backoffMaxMs, Math.max(headerMs, expMs));
      this.backoffUntilMs = Math.max(
        this.backoffUntilMs,
        this.nowFn() + delayMs
      );
      throw new LeetCodeRateLimitError(delayMs, response.status);
    }

    if (!response.ok) {
      throw new Error(`LeetCode GraphQL HTTP ${response.status}`);
    }

    this.consecutiveRateLimits = 0;
    this.backoffUntilMs = 0;

    const payload = (await response.json()) as GraphQLResponse<T>;
    if (payload.errors && payload.errors.length > 0) {
      throw new Error(payload.errors[0].message);
    }
    if (!payload.data) {
      throw new Error("LeetCode GraphQL returned empty data");
    }

    return payload.data;
  }

  private setRecentAcCache(
    cacheKey: string,
    submissions: LeetCodeSubmission[],
    limit: number
  ): void {
    const now = this.nowFn();
    // Refresh insertion order on update
    if (this.recentAcCache.has(cacheKey)) {
      this.recentAcCache.delete(cacheKey);
    }
    this.recentAcCache.set(cacheKey, {
      submissions,
      fetchedAt: now,
      limit,
    });

    if (this.recentAcCache.size > this.maxCacheEntries) {
      for (const [key, entry] of this.recentAcCache) {
        if (now - entry.fetchedAt >= this.recentAcCacheTtlMs) {
          this.recentAcCache.delete(key);
        }
        if (this.recentAcCache.size <= this.maxCacheEntries) {
          break;
        }
      }
      while (this.recentAcCache.size > this.maxCacheEntries) {
        const oldestKey = this.recentAcCache.keys().next().value;
        if (oldestKey === undefined) break;
        this.recentAcCache.delete(oldestKey);
      }
    }
  }

  async fetchUserProfile(
    username: string
  ): Promise<{ username: string; aboutMe: string } | null> {
    const data = await this.queryGraphQL<{
      matchedUser: {
        username: string;
        profile: { aboutMe: string | null } | null;
      } | null;
    }>(USER_PROFILE_QUERY, { username });

    if (!data.matchedUser) {
      return null;
    }

    return {
      username: data.matchedUser.username,
      aboutMe: data.matchedUser.profile?.aboutMe ?? "",
    };
  }

  private parseSubmissionList(
    list: Array<{
      id: string;
      title: string;
      titleSlug: string;
      timestamp: string;
    }> | null
  ): LeetCodeSubmission[] {
    const submissions: LeetCodeSubmission[] = [];
    for (const item of list ?? []) {
      const sec = Number(item.timestamp);
      if (!Number.isFinite(sec) || !item.titleSlug) continue;
      submissions.push({
        id: String(item.id),
        title: item.title,
        titleSlug: item.titleSlug,
        timestampMs: sec * 1000,
      });
    }
    return submissions;
  }

  async fetchRecentAcSubmissions(
    username: string,
    limit = 20,
    options?: { forceRefresh?: boolean }
  ): Promise<LeetCodeSubmission[]> {
    const cacheKey = username.trim().toLowerCase();
    const forceRefresh = options?.forceRefresh ?? false;

    if (!forceRefresh && this.recentAcCacheTtlMs > 0) {
      const cached = this.recentAcCache.get(cacheKey);
      if (
        cached &&
        cached.limit >= limit &&
        this.nowFn() - cached.fetchedAt < this.recentAcCacheTtlMs
      ) {
        return cached.submissions.slice(0, limit);
      }

      const inFlight = this.inFlightRecentAc.get(cacheKey);
      if (inFlight && inFlight.limit >= limit) {
        const result = await inFlight.promise;
        return result.slice(0, limit);
      }
    }

    const requestPromise = (async () => {
      const data = await this.queryGraphQL<{
        recentAcSubmissionList: Array<{
          id: string;
          title: string;
          titleSlug: string;
          timestamp: string;
        }> | null;
      }>(RECENT_AC_QUERY, { username, limit });

      const submissions = this.parseSubmissionList(data.recentAcSubmissionList);

      if (this.recentAcCacheTtlMs > 0) {
        this.setRecentAcCache(cacheKey, submissions, limit);
      }

      return submissions;
    })();

    if (!forceRefresh) {
      this.inFlightRecentAc.set(cacheKey, { limit, promise: requestPromise });
    }

    try {
      const result = await requestPromise;
      return result.slice(0, limit);
    } finally {
      const current = this.inFlightRecentAc.get(cacheKey);
      if (current?.promise === requestPromise) {
        this.inFlightRecentAc.delete(cacheKey);
      }
    }
  }

  async fetchRecentAcSubmissionsBatch(
    usernames: readonly string[],
    limit = 20,
    options?: { forceRefresh?: boolean }
  ): Promise<Map<string, LeetCodeSubmission[]>> {
    const forceRefresh = options?.forceRefresh ?? false;
    const deduped = new Map<string, string>();
    for (const raw of usernames) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!deduped.has(key)) {
        deduped.set(key, trimmed);
      }
    }

    const results = new Map<string, LeetCodeSubmission[]>();
    if (deduped.size === 0) {
      return results;
    }

    const missing: Array<{ key: string; username: string }> = [];
    for (const [key, username] of deduped) {
      if (!forceRefresh && this.recentAcCacheTtlMs > 0) {
        const cached = this.recentAcCache.get(key);
        if (
          cached &&
          cached.limit >= limit &&
          this.nowFn() - cached.fetchedAt < this.recentAcCacheTtlMs
        ) {
          results.set(key, cached.submissions.slice(0, limit));
          continue;
        }
      }
      missing.push({ key, username });
    }

    if (missing.length === 0) {
      return results;
    }

    if (missing.length === 1) {
      const subs = await this.fetchRecentAcSubmissions(
        missing[0].username,
        limit,
        options
      );
      results.set(missing[0].key, subs);
      return results;
    }

    // Batch multiple players into 1 aliased GraphQL query
    const varDefs = missing.map((_, i) => `$u${i}: String!`).join(", ");
    const fields = missing
      .map(
        (_, i) =>
          `u${i}: recentAcSubmissionList(username: $u${i}, limit: $limit) { id title titleSlug timestamp }`
      )
      .join("\n    ");
    const batchedQuery = `query(${varDefs}, $limit: Int!) {\n    ${fields}\n  }`;
    const variables: Record<string, unknown> = { limit };
    missing.forEach((entry, i) => {
      variables[`u${i}`] = entry.username;
    });

    try {
      type RawSubmission = {
        id: string;
        title: string;
        titleSlug: string;
        timestamp: string;
      };
      const data = await this.queryGraphQL<
        Record<string, RawSubmission[] | null | undefined>
      >(batchedQuery, variables);

      missing.forEach((entry, i) => {
        const rawList = data[`u${i}`] ?? null;
        const parsed = this.parseSubmissionList(rawList);
        if (this.recentAcCacheTtlMs > 0) {
          this.setRecentAcCache(entry.key, parsed, limit);
        }
        results.set(entry.key, parsed.slice(0, limit));
      });

      return results;
    } catch (err) {
      if (err instanceof LeetCodeRateLimitError) {
        throw err;
      }

      // Fallback to individual queries if aliased batch fails for non-rate-limit reasons
      const settled = await Promise.allSettled(
        missing.map(async (entry) => ({
          key: entry.key,
          subs: await this.fetchRecentAcSubmissions(
            entry.username,
            limit,
            options
          ),
        }))
      );
      for (const item of settled) {
        if (item.status === "fulfilled") {
          results.set(item.value.key, item.value.subs);
        }
      }
      return results;
    }
  }

  private async fetchProblemsByDifficulty(
    difficulty: Difficulty
  ): Promise<LeetCodeCatalogProblem[]> {
    const data = await this.queryGraphQL<{
      problemsetQuestionList: {
        questions: Array<{
          title: string;
          titleSlug: string;
          difficulty: string;
          paidOnly: boolean;
        }>;
      } | null;
    }>(QUESTION_LIST_QUERY, {
      categorySlug: "algorithms",
      limit: 250,
      skip: 0,
      filters: { difficulty: difficulty.toUpperCase() },
    });

    const questions = data.problemsetQuestionList?.questions ?? [];
    return questions
      .filter((q) => !q.paidOnly && q.title && q.titleSlug)
      .map((q) => ({
        title: q.title,
        titleSlug: q.titleSlug,
        difficulty,
      }));
  }

  async refreshProblemCatalog(): Promise<
    Record<Difficulty, LeetCodeCatalogProblem[]>
  > {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    this.refreshPromise = (async () => {
      try {
        const difficulties: Difficulty[] = ["Easy", "Medium", "Hard"];
        const settled = await Promise.allSettled(
          difficulties.map((diff) => this.fetchProblemsByDifficulty(diff))
        );

        const nextCatalog = cloneFallbackCatalog();
        let anySucceeded = false;

        difficulties.forEach((diff, index) => {
          const res = settled[index];
          if (res.status === "fulfilled" && res.value.length >= 3) {
            nextCatalog[diff] = res.value;
            anySucceeded = true;
          } else if (this.catalog[diff].length >= 3) {
            nextCatalog[diff] = this.catalog[diff];
          }
        });

        this.catalog = nextCatalog;
        if (anySucceeded) {
          this.lastFetchedAt = this.nowFn();
          if (this.catalogCachePath) {
            await this.saveCatalogToDisk();
          }
        }
        return this.catalog;
      } finally {
        this.refreshPromise = null;
      }
    })();

    return this.refreshPromise;
  }

  private async loadCatalogFromDisk(): Promise<boolean> {
    if (!this.catalogCachePath) return false;

    try {
      const raw = await fs.readFile(this.catalogCachePath, "utf8");
      const parsed = JSON.parse(raw) as {
        fetchedAt?: unknown;
        catalog?: Partial<Record<Difficulty, LeetCodeCatalogProblem[]>>;
      };

      if (
        typeof parsed.fetchedAt !== "number" ||
        !Number.isFinite(parsed.fetchedAt) ||
        this.nowFn() - parsed.fetchedAt > this.cacheTtlMs ||
        !parsed.catalog
      ) {
        return false;
      }

      const { Easy, Medium, Hard } = parsed.catalog;
      if (
        !Array.isArray(Easy) ||
        Easy.length < 3 ||
        !Array.isArray(Medium) ||
        Medium.length < 3 ||
        !Array.isArray(Hard) ||
        Hard.length < 3
      ) {
        return false;
      }

      this.catalog = { Easy, Medium, Hard };
      this.lastFetchedAt = parsed.fetchedAt;
      return true;
    } catch {
      return false;
    }
  }

  private async saveCatalogToDisk(): Promise<void> {
    if (!this.catalogCachePath) return;

    try {
      await fs.mkdir(path.dirname(this.catalogCachePath), { recursive: true });
      await fs.writeFile(
        this.catalogCachePath,
        JSON.stringify({
          fetchedAt: this.lastFetchedAt,
          catalog: this.catalog,
        }),
        "utf8"
      );
    } catch (err) {
      console.warn(
        "[LeetCode] Failed to write catalog cache:",
        err instanceof Error ? err.message : err
      );
    }
  }

  private async ensureCatalogFresh(): Promise<void> {
    if (
      this.lastFetchedAt === 0 &&
      this.catalogCachePath &&
      (await this.loadCatalogFromDisk())
    ) {
      return;
    }

    if (
      this.lastFetchedAt === 0 ||
      this.nowFn() - this.lastFetchedAt > this.cacheTtlMs
    ) {
      await this.refreshProblemCatalog();
    }
  }

  async ensureCatalogLoaded(): Promise<
    Record<Difficulty, LeetCodeCatalogProblem[]>
  > {
    await this.ensureCatalogFresh();
    return this.catalog;
  }

  async pickDuelProblems(
    difficulties: [Difficulty, Difficulty, Difficulty],
    excludeSlugs: Set<string> = new Set()
  ): Promise<MatchProblem[]> {
    await this.ensureCatalogFresh();

    const pickedSlugs = new Set<string>();
    const result: MatchProblem[] = [];

    for (let i = 0; i < 3; i += 1) {
      const difficulty = difficulties[i];
      const pool = this.catalog[difficulty];

      const preferred = pool.filter(
        (p) => !pickedSlugs.has(p.titleSlug) && !excludeSlugs.has(p.titleSlug)
      );
      const fallback = pool.filter((p) => !pickedSlugs.has(p.titleSlug));
      const candidates = preferred.length > 0 ? preferred : fallback;

      if (candidates.length === 0) {
        throw new Error(`No ${difficulty} LeetCode problems available`);
      }

      const chosen = candidates[Math.floor(Math.random() * candidates.length)];
      pickedSlugs.add(chosen.titleSlug);

      result.push({
        slot: (i + 1) as 1 | 2 | 3,
        title: chosen.title,
        title_slug: chosen.titleSlug,
        difficulty,
        points: DIFFICULTY_POINTS[difficulty],
        url: `https://leetcode.com/problems/${chosen.titleSlug}/`,
      });
    }

    return result;
  }

  getCatalogCounts(): Record<Difficulty, number> {
    return {
      Easy: this.catalog.Easy.length,
      Medium: this.catalog.Medium.length,
      Hard: this.catalog.Hard.length,
    };
  }
}
