import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getCurrentUserWithProfile } from "@/lib/queries/auth";
import { AuthScoreboardPreview } from "@/components/AuthScoreboardPreview";

export default async function HomePage() {
  const { user } = await getCurrentUserWithProfile();
  const isLoggedIn = Boolean(user);

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
      <div className="grid gap-12 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-5 space-y-6">
          <div className="space-y-3">
            <div className="font-mono text-xs uppercase tracking-wider text-amber-accent">
              Rated 1v1 Format
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-primary">
              Timed 3-problem LeetCode duels.
            </h1>
            <p className="text-sm leading-relaxed text-muted">
              Select difficulties per slot, race against a verified opponent,
              and settle Elo automatically from LeetCode accepted submissions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isLoggedIn ? (
              <>
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-1.5 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover"
                >
                  Open Arena
                  <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                </Link>
                <Link
                  href="/blogs"
                  className="rounded-md border border-border-subtle bg-surface px-4 py-2 text-sm font-medium text-primary transition-colors duration-150 hover:border-border-strong hover:bg-elevated"
                >
                  Explore Discuss
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-1.5 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover"
                >
                  Create account
                  <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                </Link>
                <Link
                  href="/login"
                  className="rounded-md border border-border-subtle bg-surface px-4 py-2 text-sm font-medium text-primary transition-colors duration-150 hover:border-border-strong hover:bg-elevated"
                >
                  Sign in
                </Link>
                <Link
                  href="/blogs"
                  className="rounded-md px-2.5 py-2 text-sm font-medium text-muted transition-colors duration-150 hover:text-primary"
                >
                  Explore Discuss
                </Link>
              </>
            )}
          </div>

          <div className="border-t border-border-subtle pt-5">
            <div className="mb-2 font-mono text-[11px] uppercase tracking-wider text-muted">
              Match Rules
            </div>
            <div className="divide-y divide-border-subtle border-y border-border-subtle font-mono text-xs">
              <div className="flex h-11 items-center justify-between">
                <span className="text-muted">Scoring</span>
                <span className="tabular-nums text-primary">
                  Easy 100 · Med 250 · Hard 500
                </span>
              </div>
              <div className="flex h-11 items-center justify-between">
                <span className="text-muted">Tie-breaker</span>
                <span className="text-primary">Earliest last AC</span>
              </div>
              <div className="flex h-11 items-center justify-between">
                <span className="text-muted">Early finish</span>
                <span className="text-primary">Instant win on 3/3 AC</span>
              </div>
              <div className="flex h-11 items-center justify-between">
                <span className="text-muted">Handle check</span>
                <span className="text-primary">LeetCode bio token</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <AuthScoreboardPreview />
        </div>
      </div>
    </div>
  );
}
