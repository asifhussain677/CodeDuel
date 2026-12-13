import type { NextFunction, Request, Response } from "express";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createRemoteJWKSet,
  decodeProtectedHeader,
  errors as joseErrors,
  jwtVerify,
  type JWTPayload,
  type JWTVerifyGetKey,
} from "jose";

export interface AuthenticatedRequest extends Request {
  userId?: string;
  userEmail?: string;
  jwtClaims?: JWTPayload;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ASYMMETRIC_ALGS = ["ES256", "ES384", "RS256", "RS384", "RS512"];

export interface VerifiedTokenResult {
  userId: string;
  email?: string;
  claims: JWTPayload;
}

export function createJwtVerifier({
  supabaseUrl,
  jwks,
}: {
  supabaseUrl: string;
  jwks?: JWTVerifyGetKey;
}) {
  const issuer = `${supabaseUrl.replace(/\/$/, "")}/auth/v1`;
  const keySet =
    jwks ?? createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));

  return async function verifyAccessToken(
    token: string
  ): Promise<VerifiedTokenResult> {
    const header = decodeProtectedHeader(token);
    if (!header.alg || !ASYMMETRIC_ALGS.includes(header.alg)) {
      throw new Error(`Unsupported JWT algorithm: ${header.alg ?? "none"}`);
    }

    const { payload } = await jwtVerify(token, keySet, {
      issuer,
      audience: "authenticated",
      algorithms: ASYMMETRIC_ALGS,
    });

    if (typeof payload.sub !== "string" || !UUID_REGEX.test(payload.sub)) {
      throw new Error("JWT missing valid sub claim");
    }

    if (payload.role !== "authenticated") {
      throw new Error("JWT missing authenticated role claim");
    }

    return {
      userId: payload.sub,
      email: typeof payload.email === "string" ? payload.email : undefined,
      claims: payload,
    };
  };
}

export function createAuthMiddleware(
  supabase: SupabaseClient,
  options?: { supabaseUrl?: string; jwks?: JWTVerifyGetKey }
) {
  const verifyJwt = options?.supabaseUrl
    ? createJwtVerifier({
        supabaseUrl: options.supabaseUrl,
        jwks: options.jwks,
      })
    : null;

  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    const token = header.slice("Bearer ".length).trim();
    if (!token) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    try {
      if (verifyJwt) {
        const { alg } = decodeProtectedHeader(token);
        if (alg === "HS256" && !options?.jwks) {
          const { data, error } = await supabase.auth.getUser(token);
          if (error || !data.user) {
            const msg = error?.message ?? "No user";
            console.warn("[Auth] Rejected HS256 token:", msg);
            res.status(401).json({
              error: /expired/i.test(msg)
                ? "Session expired. Refresh the page or sign in again."
                : "Unauthorized",
            });
            return;
          }
          req.userId = data.user.id;
          req.userEmail = data.user.email;
          next();
          return;
        }

        const verified = await verifyJwt(token);
        req.userId = verified.userId;
        req.userEmail = verified.email;
        req.jwtClaims = verified.claims;
        next();
        return;
      }

      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data.user) {
        const message = error?.message ?? "No user";
        console.warn("[Auth] Rejected Bearer token:", message);
        res.status(401).json({
          error: /expired/i.test(message)
            ? "Session expired. Refresh the page or sign in again."
            : "Unauthorized",
        });
        return;
      }

      req.userId = data.user.id;
      req.userEmail = data.user.email;
      next();
    } catch (err) {
      if (err instanceof joseErrors.JWTExpired) {
        res.status(401).json({
          error: "Session expired. Refresh the page or sign in again.",
        });
        return;
      }
      console.warn(
        "[Auth] Rejected JWT:",
        err instanceof Error ? err.message : "Unknown error"
      );
      res.status(401).json({ error: "Unauthorized" });
    }
  };
}
