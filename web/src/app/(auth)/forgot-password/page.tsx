"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { AuthScoreboardPreview } from "@/components/AuthScoreboardPreview";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSentMessage(null);

    if (!isSupabaseConfigured()) {
      setError("Supabase keys are missing in web/.env.local.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        {
          redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
        }
      );

      if (resetError) {
        setError(resetError.message);
        return;
      }

      setSentMessage(
        "If an account exists for that email, a password reset link has been sent."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to send reset link."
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
                Reset password
              </h1>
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

            {sentMessage && (
              <div className="mb-4 flex items-start gap-2 rounded-md border border-verdict-ac/40 bg-verdict-ac/10 p-3 text-xs text-verdict-ac">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0"
                  strokeWidth={1.75}
                />
                <span>{sentMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="email"
                  className="mb-1.5 block text-xs font-medium text-muted"
                >
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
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
                {loading ? "Sending..." : "Send reset link"}
              </button>
            </form>

            <p className="mt-5 text-xs text-muted">
              Remembered your password?{" "}
              <Link
                href="/login"
                className="font-medium text-primary underline underline-offset-4 hover:text-amber-accent"
              >
                Sign in
              </Link>
            </p>
          </div>
        </div>

        <div className="lg:col-span-7">
          <AuthScoreboardPreview />
        </div>
      </div>
    </div>
  );
}
