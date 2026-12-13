"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
} from "lucide-react";
import { engineFetch } from "@/lib/engine";
import { normalizeLeetCodeHandle } from "@/lib/leetcode";
import { formatCountdown } from "@/lib/scoring";
import type { LeetCodeVerification, Profile } from "@/types/database";

interface VerifyInitResponse {
  code: string;
  leetcode_username: string;
  expires_at: string;
}

interface VerifyConfirmResponse {
  verified: boolean;
  leetcode_username: string;
}

export function LeetCodeVerifyPanel({
  profile,
  initialVerification,
}: {
  profile: Profile;
  initialVerification: LeetCodeVerification | null;
}) {
  const router = useRouter();
  const [changingHandle, setChangingHandle] = useState(false);
  const [handleInput, setHandleInput] = useState(
    profile.leetcode_username ?? ""
  );
  const [verification, setVerification] = useState<{
    code: string;
    leetcode_username: string;
    expires_at: string;
  } | null>(
    initialVerification
      ? {
          code: initialVerification.code,
          leetcode_username: initialVerification.leetcode_username,
          expires_at: initialVerification.expires_at,
        }
      : null
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verifiedMessage, setVerifiedMessage] = useState<string | null>(null);

  useEffect(() => {
    if ((profile.leetcode_verified && !changingHandle) || !verification) return;
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, [profile.leetcode_verified, changingHandle, verification]);

  const isTokenExpired =
    verification !== null && Date.parse(verification.expires_at) <= nowMs;

  async function handleGenerateToken(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setVerifiedMessage(null);

    const trimmed = normalizeLeetCodeHandle(handleInput);
    if (!trimmed) {
      setError("Enter your LeetCode handle first.");
      return;
    }
    setHandleInput(trimmed);

    setGenerating(true);
    try {
      const res = await engineFetch<VerifyInitResponse>("/api/verify/init", {
        method: "POST",
        body: { leetcode_username: trimmed },
        requireAuth: true,
      });

      if (!res.ok || !res.data) {
        setError(res.error ?? "Failed to generate verification token.");
        return;
      }

      setVerification(res.data);
      setHandleInput(res.data.leetcode_username);
      setNowMs(Date.now());
      router.refresh();
    } finally {
      setGenerating(false);
    }
  }

  async function handleConfirmBio() {
    setError(null);
    setVerifiedMessage(null);
    setConfirming(true);

    try {
      const res = await engineFetch<VerifyConfirmResponse>(
        "/api/verify/confirm",
        {
          method: "POST",
          requireAuth: true,
        }
      );

      if (!res.ok || !res.data) {
        setError(res.error ?? "Bio verification failed.");
        return;
      }

      setVerification(null);
      setChangingHandle(false);
      setVerifiedMessage(`Verified lc/${res.data.leetcode_username}.`);
      router.refresh();
    } finally {
      setConfirming(false);
    }
  }

  async function handleCopy() {
    if (!verification) return;
    try {
      await navigator.clipboard.writeText(verification.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Copy failed — select and copy the token manually.");
    }
  }

  const showVerifiedSummary =
    profile.leetcode_verified && profile.leetcode_username && !changingHandle;

  return (
    <section>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-primary">LeetCode</h2>
        {showVerifiedSummary && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setVerifiedMessage(null);
              setChangingHandle(true);
            }}
            className="text-xs font-medium text-muted transition-colors duration-150 hover:text-primary cursor-pointer"
          >
            Change handle
          </button>
        )}
      </div>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-md border border-verdict-wa/40 bg-verdict-wa/10 p-3 text-xs text-verdict-wa">
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0"
            strokeWidth={1.75}
          />
          <span>{error}</span>
        </div>
      )}

      {verifiedMessage && (
        <div className="mb-4 flex items-start gap-2 rounded-md border border-verdict-ac/40 bg-verdict-ac/10 p-3 text-xs text-verdict-ac">
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0"
            strokeWidth={1.75}
          />
          <span>{verifiedMessage}</span>
        </div>
      )}

      {showVerifiedSummary ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface px-4 py-3 text-xs">
          <div className="flex items-center gap-2.5 font-mono">
            <span className="h-2 w-2 rounded-full bg-verdict-ac" />
            <span className="font-semibold text-verdict-ac">Verified</span>
            <span className="text-muted">·</span>
            <a
              href={`https://leetcode.com/u/${encodeURIComponent(
                profile.leetcode_username!
              )}/`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              lc/{profile.leetcode_username}
              <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
            </a>
          </div>
          <span className="font-mono text-[11px] text-muted">
            Ready for ranked duels
          </span>
        </div>
      ) : (
        <div className="max-w-2xl space-y-4 rounded-lg border border-border-subtle bg-surface p-4">
          <form
            onSubmit={handleGenerateToken}
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <label
                htmlFor="verify-lc-handle"
                className="mb-1.5 block text-xs font-medium text-muted"
              >
                LeetCode handle
              </label>
              <input
                id="verify-lc-handle"
                type="text"
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value)}
                placeholder="lee215"
                className="w-full rounded-md border border-border-subtle bg-canvas px-3 py-2 font-mono text-sm text-primary placeholder-muted/50 outline-none transition-colors duration-150 focus:border-border-strong"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={generating}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-border-strong bg-elevated px-3.5 py-2 text-xs font-semibold text-primary transition-colors duration-150 hover:bg-border-subtle disabled:opacity-50 cursor-pointer"
              >
                {generating && (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    strokeWidth={1.75}
                  />
                )}
                {generating
                  ? "Checking..."
                  : verification
                  ? "Regenerate"
                  : "Generate token"}
              </button>
              {changingHandle && (
                <button
                  type="button"
                  onClick={() => {
                    setChangingHandle(false);
                    setError(null);
                  }}
                  className="rounded-md border border-border-subtle bg-canvas px-3 py-2 text-xs font-medium text-muted transition-colors duration-150 hover:text-primary cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          {verification && (
            <div className="space-y-3 border-t border-border-subtle pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <a
                  href="https://leetcode.com/profile/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4 hover:text-amber-accent"
                >
                  LeetCode Bio Settings
                  <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                </a>
                <span
                  className={`inline-flex items-center gap-1 font-mono tabular-nums ${
                    isTokenExpired ? "text-verdict-wa" : "text-amber-accent"
                  }`}
                >
                  <Clock className="h-3 w-3" strokeWidth={1.75} />
                  {isTokenExpired
                    ? "Expired"
                    : formatCountdown(verification.expires_at, nowMs)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <code className="flex-1 rounded-md border border-border-subtle bg-canvas px-3 py-2 font-mono text-xs text-primary">
                  {verification.code}
                </code>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-canvas px-3 py-2 text-xs font-medium text-muted transition-colors duration-150 hover:border-border-strong hover:text-primary cursor-pointer"
                >
                  {copied ? (
                    <Check
                      className="h-3.5 w-3.5 text-verdict-ac"
                      strokeWidth={1.75}
                    />
                  ) : (
                    <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                  )}
                  {copied ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  disabled={confirming || isTokenExpired}
                  onClick={handleConfirmBio}
                  className="inline-flex items-center gap-1.5 rounded-md bg-accent px-4 py-2 text-xs font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                >
                  {confirming && (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      strokeWidth={1.75}
                    />
                  )}
                  {confirming ? "Verifying..." : "Verify bio"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
