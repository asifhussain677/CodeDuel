import crypto from "node:crypto";
import { Router, type RequestHandler } from "express";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import {
  normalizeLeetCodeHandle,
  type LeetCodeClient,
} from "../services/leetcode.js";
import type { LeetCodeVerificationRow, ProfileRow } from "../types.js";

const initBodySchema = z.object({
  leetcode_username: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{1,40}$/, "Invalid LeetCode username format")
    .optional(),
});

export function createVerifyRouter(
  supabase: SupabaseClient,
  leetcode: LeetCodeClient,
  requireAuth: RequestHandler
): Router {
  const router = Router();

  router.post("/init", requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.userId!;
    const rawObj =
      req.body && typeof req.body === "object"
        ? (req.body as Record<string, unknown>)
        : {};
    const normalizedBody = {
      ...rawObj,
      ...(typeof rawObj.leetcode_username === "string"
        ? {
            leetcode_username: normalizeLeetCodeHandle(
              rawObj.leetcode_username
            ),
          }
        : {}),
    };
    const parsed = initBodySchema.safeParse(normalizedBody);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid request body",
      });
      return;
    }

    const { data: profileData, error: profileErr } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    if (profileErr || !profileData) {
      res.status(404).json({ error: "Player profile not found" });
      return;
    }

    const profile = profileData as ProfileRow;
    const targetHandle =
      parsed.data.leetcode_username ?? profile.leetcode_username;

    if (!targetHandle) {
      res.status(400).json({
        error: "Set a LeetCode handle before initiating verification",
      });
      return;
    }

    if (
      profile.leetcode_verified &&
      profile.leetcode_username?.toLowerCase() === targetHandle.toLowerCase()
    ) {
      res.status(400).json({
        error: "This LeetCode handle is already verified",
      });
      return;
    }

    // Ensure no other user has already verified this LeetCode handle
    const { data: claimed } = await supabase
      .from("profiles")
      .select("id")
      .ilike("leetcode_username", targetHandle)
      .eq("leetcode_verified", true)
      .neq("id", userId)
      .maybeSingle();

    if (claimed) {
      res.status(409).json({
        error: "This LeetCode handle is already verified by another account",
      });
      return;
    }

    // Confirm the handle exists on LeetCode
    let lcProfile: { username: string; aboutMe: string } | null = null;
    try {
      lcProfile = await leetcode.fetchUserProfile(targetHandle);
    } catch {
      res.status(502).json({
        error: "Could not reach LeetCode to check that handle. Try again.",
      });
      return;
    }

    if (!lcProfile) {
      res.status(404).json({
        error: `LeetCode user "${targetHandle}" was not found`,
      });
      return;
    }

    if (
      profile.leetcode_username?.toLowerCase() !==
      lcProfile.username.toLowerCase()
    ) {
      const { error: updateHandleErr } = await supabase
        .from("profiles")
        .update({
          leetcode_username: lcProfile.username,
          leetcode_verified: false,
        })
        .eq("id", userId);

      if (updateHandleErr) {
        console.error("[Verify] Failed to update handle:", updateHandleErr.message);
        res.status(500).json({ error: "Failed to update profile" });
        return;
      }
    }

    const code = `duel-verify-${crypto.randomBytes(4).toString("hex")}`;
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    const { error: upsertErr } = await supabase
      .from("leetcode_verifications")
      .upsert(
        {
          user_id: userId,
          leetcode_username: lcProfile.username,
          code,
          expires_at: expiresAt,
        },
        { onConflict: "user_id" }
      );

    if (upsertErr) {
      console.error("[Verify] Failed to save token:", upsertErr.message);
      res.status(500).json({ error: "Failed to save verification token" });
      return;
    }

    res.json({
      code,
      leetcode_username: lcProfile.username,
      expires_at: expiresAt,
    });
  });

  router.post(
    "/confirm",
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const userId = req.userId!;

      const [{ data: profileData }, { data: verificationData }] =
        await Promise.all([
          supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
          supabase
            .from("leetcode_verifications")
            .select("*")
            .eq("user_id", userId)
            .maybeSingle(),
        ]);

      if (!profileData) {
        res.status(404).json({ error: "Player profile not found" });
        return;
      }

      if (!verificationData) {
        res.status(400).json({
          error: "No active verification request. Generate a bio token first.",
        });
        return;
      }

      const profile = profileData as ProfileRow;
      const verification = verificationData as LeetCodeVerificationRow;

      if (Date.parse(verification.expires_at) <= Date.now()) {
        res.status(400).json({
          error: "Verification token expired. Generate a new one.",
        });
        return;
      }

      if (
        !profile.leetcode_username ||
        profile.leetcode_username.toLowerCase() !==
          verification.leetcode_username.toLowerCase()
      ) {
        res.status(400).json({
          error:
            "LeetCode handle changed after token generation. Generate a new token.",
        });
        return;
      }

      let lcProfile: { username: string; aboutMe: string } | null = null;
      try {
        lcProfile = await leetcode.fetchUserProfile(
          verification.leetcode_username
        );
      } catch {
        res.status(502).json({
          error: "Could not reach LeetCode right now. Try again shortly.",
        });
        return;
      }

      if (!lcProfile) {
        res.status(404).json({
          error: `LeetCode user "${verification.leetcode_username}" not found`,
        });
        return;
      }

      if (!lcProfile.aboutMe.includes(verification.code)) {
        res.status(400).json({
          error: `Token "${verification.code}" not found in LeetCode bio (Summary / About Me). Save it on LeetCode and retry.`,
        });
        return;
      }

      const { error: verifyErr } = await supabase
        .from("profiles")
        .update({
          leetcode_username: lcProfile.username,
          leetcode_verified: true,
        })
        .eq("id", userId);

      if (verifyErr) {
        if (verifyErr.code === "23505") {
          res.status(409).json({
            error: "This LeetCode handle is already verified by another account",
          });
          return;
        }
        console.error("[Verify] Failed to mark verified:", verifyErr.message);
        res.status(500).json({ error: "Failed to verify handle" });
        return;
      }

      await supabase
        .from("leetcode_verifications")
        .delete()
        .eq("user_id", userId);

      res.json({
        verified: true,
        leetcode_username: lcProfile.username,
      });
    }
  );

  return router;
}
