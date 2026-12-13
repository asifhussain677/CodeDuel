import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { LeetCodeClient } from "./leetcode.js";
import { MatchManager, computeNextPollDelayMs } from "./matchManager.js";

describe("computeNextPollDelayMs", () => {
  const startedAtMs = 1_000_000;
  const endsAtMs = startedAtMs + 30 * 60_000;

  it("waits out the 30s initial grace window right after match start", () => {
    const delay = computeNextPollDelayMs({
      nowMs: startedAtMs + 5_000,
      startedAtMs,
      endsAtMs,
      baseIntervalMs: 25_000,
      jitterMs: 3_000,
      randomFn: () => 0.5,
    });
    expect(delay).toBe(26_500);
  });

  it("uses steady-state base interval in the middle of the match", () => {
    const delay = computeNextPollDelayMs({
      nowMs: startedAtMs + 10 * 60_000,
      startedAtMs,
      endsAtMs,
      baseIntervalMs: 25_000,
      jitterMs: 3_000,
      randomFn: () => 0.5,
    });
    expect(delay).toBe(25_000);
  });

  it("tightens polling to 10s in the final 2 minutes", () => {
    const delay = computeNextPollDelayMs({
      nowMs: endsAtMs - 90_000,
      startedAtMs,
      endsAtMs,
      baseIntervalMs: 25_000,
      jitterMs: 3_000,
      randomFn: () => 0.5,
    });
    expect(delay).toBe(10_000);
  });
});

describe("MatchManager timer resilience", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function createManager() {
    const supabase = {} as unknown as SupabaseClient;
    const leetcode = {} as unknown as LeetCodeClient;
    return new MatchManager(supabase, leetcode, 25_000, 0);
  }

  it("still calls finalizeMatch(timeout) when pre-timeout pollMatchOnce rejects", async () => {
    vi.useFakeTimers();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const manager = createManager();

    const pollSpy = vi
      .spyOn(manager, "pollMatchOnce")
      .mockRejectedValue(new Error("transient poll error"));
    const finalizeSpy = vi
      .spyOn(manager, "finalizeMatch")
      .mockImplementation(async (id) => {
        manager.stopTrackingMatch(id);
        return null;
      });

    const now = Date.now();
    manager.startTrackingMatch(
      "match-1",
      new Date(now + 5_000).toISOString(),
      new Date(now - 60_000).toISOString()
    );

    await vi.advanceTimersByTimeAsync(5_000);

    expect(pollSpy).toHaveBeenCalledWith("match-1", { forceRefresh: true });
    expect(finalizeSpy).toHaveBeenCalledWith("match-1", "timeout");
    expect(manager.getActiveMatchCount()).toBe(0);
    expect(errorSpy).toHaveBeenCalled();

    manager.shutdown();
  });

  it("catches finalizeMatch rejection on timeout and keeps match tracked for retry", async () => {
    vi.useFakeTimers();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const manager = createManager();

    vi.spyOn(manager, "pollMatchOnce").mockResolvedValue(undefined);
    const finalizeSpy = vi
      .spyOn(manager, "finalizeMatch")
      .mockRejectedValue(new Error("supabase transient outage"));

    const now = Date.now();
    manager.startTrackingMatch(
      "match-2",
      new Date(now + 5_000).toISOString(),
      new Date(now - 60_000).toISOString()
    );

    await vi.advanceTimersByTimeAsync(5_000);

    expect(finalizeSpy).toHaveBeenCalledWith("match-2", "timeout");
    expect(manager.getActiveMatchCount()).toBe(1);
    expect(errorSpy).toHaveBeenCalled();

    manager.shutdown();
    expect(manager.getActiveMatchCount()).toBe(0);
  });
});
