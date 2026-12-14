import "dotenv/config";
import path from "node:path";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  CORS_ORIGIN: z.string().min(1).default("http://localhost:3000"),
  SUPABASE_URL: z.string().url("SUPABASE_URL must be a valid URL"),
  SUPABASE_SERVICE_ROLE_KEY: z
    .string()
    .min(1, "SUPABASE_SERVICE_ROLE_KEY is required"),
  POLL_INTERVAL_MS: z.coerce.number().int().min(3000).default(25000),
  PROBLEM_CACHE_TTL_HOURS: z.coerce.number().min(1).default(24),
  CATALOG_CACHE_PATH: z.string().optional(),
  MAX_ACTIVE_DUELS: z.coerce.number().int().min(1).max(200).default(20),
  LEETCODE_RECENT_AC_CACHE_MS: z.coerce
    .number()
    .int()
    .min(0)
    .max(60000)
    .default(5000),
  LEETCODE_MAX_CONCURRENT: z.coerce.number().int().min(1).max(10).default(2),
  LEETCODE_MIN_REQUEST_SPACING_MS: z.coerce
    .number()
    .int()
    .min(0)
    .max(5000)
    .default(200),
});

export interface AppConfig {
  nodeEnv: "development" | "production" | "test";
  port: number;
  trustProxy: number;
  corsOrigins: string[];
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  pollIntervalMs: number;
  problemCacheTtlMs: number;
  catalogCachePath: string;
  maxActiveDuels: number;
  recentAcCacheTtlMs: number;
  leetcodeMaxConcurrent: number;
  leetcodeMinSpacingMs: number;
}

export function parseCorsOrigins(raw: string): string[] {
  const origins = raw
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return origins.length > 0 ? origins : ["http://localhost:3000"];
}

export function loadConfig(): AppConfig {
  const parsed = envSchema.parse(process.env);
  const corsOrigins = parseCorsOrigins(parsed.CORS_ORIGIN);

  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    trustProxy: parsed.TRUST_PROXY,
    corsOrigins,
    supabaseUrl: parsed.SUPABASE_URL,
    supabaseServiceRoleKey: parsed.SUPABASE_SERVICE_ROLE_KEY,
    pollIntervalMs: parsed.POLL_INTERVAL_MS,
    problemCacheTtlMs: parsed.PROBLEM_CACHE_TTL_HOURS * 60 * 60 * 1000,
    catalogCachePath:
      parsed.CATALOG_CACHE_PATH?.trim() ||
      path.resolve(process.cwd(), ".cache/leetcode-catalog.json"),
    maxActiveDuels: parsed.MAX_ACTIVE_DUELS,
    recentAcCacheTtlMs: parsed.LEETCODE_RECENT_AC_CACHE_MS,
    leetcodeMaxConcurrent: parsed.LEETCODE_MAX_CONCURRENT,
    leetcodeMinSpacingMs: parsed.LEETCODE_MIN_REQUEST_SPACING_MS,
  };
}
