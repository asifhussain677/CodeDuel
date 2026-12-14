import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createApp } from "./app.js";
import { parseCorsOrigins, type AppConfig } from "./config.js";
import type { LeetCodeClient } from "./services/leetcode.js";
import type { MatchManager } from "./services/matchManager.js";

function makeConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: "production",
    port: 0,
    trustProxy: 1,
    corsOrigins: ["https://code-duel-zeta.vercel.app"],
    supabaseUrl: "https://example.supabase.co",
    supabaseServiceRoleKey: "test-key",
    pollIntervalMs: 25_000,
    problemCacheTtlMs: 86_400_000,
    catalogCachePath: "/tmp/nonexistent-catalog.json",
    maxActiveDuels: 20,
    recentAcCacheTtlMs: 5_000,
    leetcodeMaxConcurrent: 2,
    leetcodeMinSpacingMs: 200,
    ...overrides,
  };
}

function makeDeps() {
  const supabase = {} as unknown as SupabaseClient;
  const leetcode = {
    getCatalogCounts: () => ({ Easy: 10, Medium: 10, Hard: 10 }),
    getRateLimitStatus: () => ({ active: false, retryAfterMs: 0 }),
  } as unknown as LeetCodeClient;
  const matchManager = {
    getActiveMatchCount: () => 2,
  } as unknown as MatchManager;
  return { supabase, leetcode, matchManager };
}

describe("parseCorsOrigins", () => {
  it("trims whitespace and strips trailing slashes", () => {
    expect(
      parseCorsOrigins(
        "https://code-duel-zeta.vercel.app/, http://localhost:3000/ , "
      )
    ).toEqual(["https://code-duel-zeta.vercel.app", "http://localhost:3000"]);
  });

  it("falls back to localhost:3000 when empty", () => {
    expect(parseCorsOrigins("   ,  ")).toEqual(["http://localhost:3000"]);
  });
});

describe("createApp HTTP hardening", () => {
  let server: Server | null = null;

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
  });

  async function startServer(config: AppConfig): Promise<string> {
    const app = createApp({ config, ...makeDeps() });
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const addr = server.address() as AddressInfo;
    return `http://127.0.0.1:${addr.port}`;
  }

  it("returns minimal /api/health telemetry in production", async () => {
    const baseUrl = await startServer(makeConfig({ nodeEnv: "production" }));
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toEqual({
      status: "ok",
      activeMatches: 2,
      maxActiveMatches: 20,
    });
  });

  it("allows configured Vercel origin in CORS and blocks unknown origins", async () => {
    const baseUrl = await startServer(
      makeConfig({
        corsOrigins: parseCorsOrigins("https://code-duel-zeta.vercel.app/"),
      })
    );

    const allowed = await fetch(`${baseUrl}/api/health`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://code-duel-zeta.vercel.app",
        "Access-Control-Request-Method": "GET",
      },
    });
    expect(allowed.headers.get("access-control-allow-origin")).toBe(
      "https://code-duel-zeta.vercel.app"
    );

    const blocked = await fetch(`${baseUrl}/api/health`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://evil.example",
        "Access-Control-Request-Method": "GET",
      },
    });
    expect(blocked.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("returns 413 for oversized JSON bodies and 400 for malformed JSON", async () => {
    const baseUrl = await startServer(makeConfig());

    const bigRes = await fetch(`${baseUrl}/api/matchmaking/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: "x".repeat(25_000) }),
    });
    expect(bigRes.status).toBe(413);
    expect(await bigRes.json()).toEqual({ error: "Request payload too large" });

    const badJsonRes = await fetch(`${baseUrl}/api/matchmaking/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad json",
    });
    expect(badJsonRes.status).toBe(400);
    expect(await badJsonRes.json()).toEqual({
      error: "Invalid JSON request body",
    });
  });
});
