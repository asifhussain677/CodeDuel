import { beforeAll, describe, expect, it } from "vitest";
import {
  SignJWT,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  type JWTVerifyGetKey,
} from "jose";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Response } from "express";
import {
  createAuthMiddleware,
  type AuthenticatedRequest,
} from "./auth.js";

const SUPABASE_URL = "https://example-project.supabase.co";
const ISSUER = `${SUPABASE_URL}/auth/v1`;
const VALID_SUB = "3c77ddd5-b69a-4a99-958f-710986513281";

function createMockRes() {
  const state: { statusCode: number; body: unknown } = {
    statusCode: 200,
    body: null,
  };
  const res = {
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      state.body = payload;
      return res;
    },
  };
  return { res: res as unknown as Response, state };
}

describe("createAuthMiddleware (JWKS ES256)", () => {
  let privateKey: CryptoKey;
  let otherPrivateKey: CryptoKey;
  let jwks: JWTVerifyGetKey;
  const mockSupabase = {} as SupabaseClient;

  beforeAll(async () => {
    const pair = await generateKeyPair("ES256");
    privateKey = pair.privateKey;
    const publicJwk = await exportJWK(pair.publicKey);
    publicJwk.kid = "test-kid-1";
    publicJwk.alg = "ES256";
    jwks = createLocalJWKSet({ keys: [publicJwk] });

    const other = await generateKeyPair("ES256");
    otherPrivateKey = other.privateKey;
  });

  async function signToken(
    overrides?: {
      sub?: string;
      role?: string;
      aud?: string;
      iss?: string;
      expOffsetSec?: number;
      key?: CryptoKey;
    }
  ) {
    const nowSec = Math.floor(Date.now() / 1000);
    return new SignJWT({
      role: overrides?.role ?? "authenticated",
      email: "player@example.com",
    })
      .setProtectedHeader({ alg: "ES256", kid: "test-kid-1" })
      .setSubject(overrides?.sub ?? VALID_SUB)
      .setIssuer(overrides?.iss ?? ISSUER)
      .setAudience(overrides?.aud ?? "authenticated")
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + (overrides?.expOffsetSec ?? 300))
      .sign(overrides?.key ?? privateKey);
  }

  it("authenticates a valid ES256 Supabase JWT locally", async () => {
    const middleware = createAuthMiddleware(mockSupabase, {
      supabaseUrl: SUPABASE_URL,
      jwks,
    });
    const token = await signToken();
    const req = {
      headers: { authorization: `Bearer ${token}` },
    } as AuthenticatedRequest;
    const { res, state } = createMockRes();
    let nextCalled = false;

    await middleware(req, res, () => {
      nextCalled = true;
    });

    expect(nextCalled).toBe(true);
    expect(state.statusCode).toBe(200);
    expect(req.userId).toBe(VALID_SUB);
    expect(req.userEmail).toBe("player@example.com");
    expect(req.jwtClaims?.sub).toBe(VALID_SUB);
  });

  it("returns explicit expired-session message on expired ES256 JWT", async () => {
    const middleware = createAuthMiddleware(mockSupabase, {
      supabaseUrl: SUPABASE_URL,
      jwks,
    });
    const token = await signToken({ expOffsetSec: -60 });
    const req = {
      headers: { authorization: `Bearer ${token}` },
    } as AuthenticatedRequest;
    const { res, state } = createMockRes();
    let nextCalled = false;

    await middleware(req, res, () => {
      nextCalled = true;
    });

    expect(nextCalled).toBe(false);
    expect(state.statusCode).toBe(401);
    expect(state.body).toEqual({
      error: "Session expired. Refresh the page or sign in again.",
    });
  });

  it("rejects tokens signed with wrong key, wrong issuer, wrong audience, or wrong role", async () => {
    const middleware = createAuthMiddleware(mockSupabase, {
      supabaseUrl: SUPABASE_URL,
      jwks,
    });

    const badTokens = await Promise.all([
      signToken({ key: otherPrivateKey }),
      signToken({ iss: "https://evil.supabase.co/auth/v1" }),
      signToken({ aud: "anon" }),
      signToken({ role: "anon" }),
      signToken({ sub: "not-a-uuid" }),
    ]);

    for (const token of badTokens) {
      const req = {
        headers: { authorization: `Bearer ${token}` },
      } as AuthenticatedRequest;
      const { res, state } = createMockRes();
      let nextCalled = false;

      await middleware(req, res, () => {
        nextCalled = true;
      });

      expect(nextCalled).toBe(false);
      expect(state.statusCode).toBe(401);
      expect(state.body).toEqual({ error: "Unauthorized" });
    }
  });

  it("rejects missing or malformed Authorization headers", async () => {
    const middleware = createAuthMiddleware(mockSupabase, {
      supabaseUrl: SUPABASE_URL,
      jwks,
    });

    for (const authHeader of [undefined, "", "Basic abc", "Bearer "]) {
      const req = {
        headers: authHeader !== undefined ? { authorization: authHeader } : {},
      } as AuthenticatedRequest;
      const { res, state } = createMockRes();
      let nextCalled = false;

      await middleware(req, res, () => {
        nextCalled = true;
      });

      expect(nextCalled).toBe(false);
      expect(state.statusCode).toBe(401);
      expect(state.body).toEqual({ error: "Unauthorized" });
    }
  });
});
