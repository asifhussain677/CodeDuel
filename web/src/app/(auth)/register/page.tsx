"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { normalizeLeetCodeHandle } from "@/lib/leetcode";
import { BASE_RATING } from "@/lib/rating";
import { AuthScoreboardPreview } from "@/components/AuthScoreboardPreview";

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,24}$/;

export default function RegisterPage() {
  const router = useRouter();

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [leetcodeUsername, setLeetcodeUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(
    null
  );
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setConfirmationMessage(null);

    if (!isSupabaseConfigured()) {
      setError("Supabase keys are missing in web/.env.local.");
      return;
    }

    const cleanUsername = username.trim();
    if (!USERNAME_REGEX.test(cleanUsername)) {
      setError(
        "Handle must be 3–24 characters using letters, numbers, or underscores."
      );
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();

      const { data: existing } = await supabase
        .from("profiles")
        .select("id")
        .ilike("username", cleanUsername)
        .maybeSingle();

      if (existing) {
        setError("That handle is already taken.");
        return;
      }

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            username: cleanUsername,
          },
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        return;
      }

      if (data.session && data.user) {
        const cleanLc = normalizeLeetCodeHandle(leetcodeUsername);
        if (cleanLc) {
          await supabase
            .from("profiles")
            .update({ leetcode_username: cleanLc })
            .eq("id", data.user.id);
        }
        router.push("/dashboard");
        router.refresh();
        return;
      }

      setConfirmationMessage(
        "Account created. Check your inbox to confirm your email before signing in."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to register.");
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
                Create account
              </h1>
              <p className="mt-1 text-sm text-muted">
                Initial rating starts at{" "}
                <span className="font-mono tabular-nums text-primary">
                  {BASE_RATING}
                </span>
                .
              </p>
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

            {confirmationMessage && (
              <div className="mb-4 flex items-start gap-2 rounded-md border border-verdict-ac/40 bg-verdict-ac/10 p-3 text-xs text-verdict-ac">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0"
                  strokeWidth={1.75}
                />
                <span>{confirmationMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="username"
                  className="mb-1.5 block text-xs font-medium text-muted"
                >
                  Handle
                </label>
                <input
                  id="username"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="algo_knight"
                  className="w-full rounded-md border border-border-subtle bg-surface px-3 py-2 font-mono text-sm text-primary placeholder-muted/50 outline-none transition-colors duration-150 focus:border-border-strong"
                />
              </div>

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

              <div>
                <label
                  htmlFor="password"
                  className="mb-1.5 block text-xs font-medium text-muted"
                >
                  Password
                </label>
                <input
                  id="password"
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
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <label
                    htmlFor="leetcode"
                    className="font-medium text-muted"
                  >
                    LeetCode handle
                  </label>
                  <span className="text-muted/70">Optional</span>
                </div>
                <input
                  id="leetcode"
                  type="text"
                  value={leetcodeUsername}
                  onChange={(e) => setLeetcodeUsername(e.target.value)}
                  placeholder="lee215"
                  className="w-full rounded-md border border-border-subtle bg-surface px-3 py-2 font-mono text-sm text-primary placeholder-muted/50 outline-none transition-colors duration-150 focus:border-border-strong"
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
                {loading ? "Creating account..." : "Create account"}
              </button>
            </form>

            <p className="mt-5 text-xs text-muted">
              Already registered?{" "}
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
