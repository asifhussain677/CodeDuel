"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { AuthScoreboardPreview } from "@/components/AuthScoreboardPreview";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasRecoverySession, setHasRecoverySession] = useState(false);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function checkSession() {
      if (!isSupabaseConfigured()) {
        if (!cancelled) {
          setError("Supabase keys are missing in web/.env.local.");
          setCheckingSession(false);
        }
        return;
      }

      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!cancelled) {
          setHasRecoverySession(Boolean(user));
        }
      } catch {
        if (!cancelled) {
          setHasRecoverySession(false);
        }
      } finally {
        if (!cancelled) {
          setCheckingSession(false);
        }
      }
    }

    void checkSession();

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        setError(updateError.message);
        return;
      }

      setSuccess("Password updated.");
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update password."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
      <div className="grid gap-12 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-5">
          <div className="w-full max-w-sm">
            <div className="mb-6">
              <h1 className="text-xl font-semibold tracking-tight text-primary">
                Set new password
              </h1>
            </div>

            {checkingSession ? (
              <div className="flex items-center gap-2 text-xs text-muted">
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  strokeWidth={1.75}
                />
                Verifying reset session...
              </div>
            ) : !hasRecoverySession ? (
              <div className="space-y-4">
                <div className="flex items-start gap-2 rounded-md border border-verdict-wa/40 bg-verdict-wa/10 p-3 text-xs text-verdict-wa">
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    strokeWidth={1.75}
                  />
                  <span>
                    {error ??
                      "Reset link is invalid or expired. Request a new one."}
                  </span>
                </div>
                <Link
                  href="/forgot-password"
                  className="inline-flex rounded-md bg-accent px-4 py-2 text-xs font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover"
                >
                  Request reset link
                </Link>
              </div>
            ) : (
              <>
                {error && (
                  <div className="mb-4 flex items-start gap-2 rounded-md border border-verdict-wa/40 bg-verdict-wa/10 p-3 text-xs text-verdict-wa">
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      strokeWidth={1.75}
                    />
                    <span>{error}</span>
                  </div>
                )}

                {success && (
                  <div className="mb-4 flex items-start gap-2 rounded-md border border-verdict-ac/40 bg-verdict-ac/10 p-3 text-xs text-verdict-ac">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0"
                      strokeWidth={1.75}
                    />
                    <span>{success}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="new-password"
                      className="mb-1.5 block text-xs font-medium text-muted"
                    >
                      New password
                    </label>
                    <input
                      id="new-password"
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      className="w-full rounded-md border border-border-subtle bg-surface px-3 py-2 text-sm text-primary placeholder-muted/50 outline-none transition-colors duration-150 focus:border-border-strong"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="confirm-password"
                      className="mb-1.5 block text-xs font-medium text-muted"
                    >
                      Confirm password
                    </label>
                    <input
                      id="confirm-password"
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat password"
                      className="w-full rounded-md border border-border-subtle bg-surface px-3 py-2 text-sm text-primary placeholder-muted/50 outline-none transition-colors duration-150 focus:border-border-strong"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="flex w-full items-center justify-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                  >
                    {loading && (
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        strokeWidth={1.75}
                      />
                    )}
                    {loading ? "Updating..." : "Update password"}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>

        <div className="lg:col-span-7">
          <AuthScoreboardPreview />
        </div>
      </div>
    </div>
  );
}
