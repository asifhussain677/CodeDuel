import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertCircle, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserWithProfile } from "@/lib/queries/auth";
import { OpponentSearch } from "@/components/OpponentSearch";
import { QuickMatchCard } from "@/components/QuickMatchCard";
import { ChallengeCenter } from "@/components/ChallengeCenter";
import { ArenaCapacityBadge } from "@/components/ArenaCapacityBadge";
import { BASE_RATING, getRatingTier } from "@/lib/rating";
import type { Match } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { user, profile: typedProfile } = await getCurrentUserWithProfile();

  if (!user) {
    redirect("/login?next=/dashboard");
  }

  let activeMatch: Match | null = null;
  let activeOpponentName = "opponent";

  if (typedProfile) {
    const supabase = await createClient();
    const { data: activeData } = await supabase
      .from("matches")
      .select("*")
      .eq("status", "active")
      .or(`player1_id.eq.${user.id},player2_id.eq.${user.id}`)
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (activeData) {
      activeMatch = activeData as Match;
      const opponentId =
        activeMatch.player1_id === user.id
          ? activeMatch.player2_id
          : activeMatch.player1_id;

      const { data: oppData } = await supabase
        .from("profiles")
        .select("username")
        .eq("id", opponentId)
        .maybeSingle();

      if (oppData?.username) {
        activeOpponentName = oppData.username;
      }
    }
  }

  const myActiveScore = activeMatch
    ? activeMatch.player1_id === user.id
      ? activeMatch.player1_score
      : activeMatch.player2_score
    : 0;
  const oppActiveScore = activeMatch
    ? activeMatch.player1_id === user.id
      ? activeMatch.player2_score
      : activeMatch.player1_score
    : 0;

  const rating = typedProfile?.rating ?? BASE_RATING;
  const tier = getRatingTier(rating);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border-subtle bg-surface p-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-primary">
            Arena
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-sm">
            <span className="font-medium text-primary">
              @{typedProfile?.username ?? "unknown"}
            </span>
            <span
              style={{ color: tier.colorHex }}
              className="rounded-md border border-border-subtle bg-canvas px-2 py-0.5 text-xs font-semibold"
            >
              {tier.title}
            </span>
            <span className="font-semibold tabular-nums text-amber-accent">
              {rating} Elo
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs sm:text-[13px]">
          <ArenaCapacityBadge />
          {typedProfile?.leetcode_verified ? (
            <span className="inline-flex items-center gap-2 rounded-md border border-border-subtle bg-canvas px-3 py-1.5 text-verdict-ac">
              <span className="h-2 w-2 rounded-full bg-verdict-ac" />
              LC Verified
            </span>
          ) : (
            <Link
              href="/profile?tab=settings"
              className="inline-flex items-center gap-2 rounded-md border border-amber-accent/40 bg-canvas px-3 py-1.5 font-medium text-amber-accent transition-colors duration-150 hover:bg-elevated"
            >
              Verify LeetCode
            </Link>
          )}
        </div>
      </div>

      {activeMatch && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-amber-accent/45 bg-surface px-5 py-4">
          <div className="flex flex-wrap items-center gap-3 font-mono text-sm">
            <span className="rounded bg-amber-accent/15 px-2 py-0.5 text-xs font-semibold text-amber-accent">
              LIVE DUEL
            </span>
            <span className="font-medium text-primary">
              vs @{activeOpponentName}
            </span>
            <span className="tabular-nums text-muted">
              Score {myActiveScore}-{oppActiveScore}
            </span>
          </div>
          <Link
            href={`/duel/${activeMatch.id}`}
            className="inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover"
          >
            Rejoin duel
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
          </Link>
        </div>
      )}

      {!typedProfile ? (
        <div className="mt-5 flex items-center gap-2.5 rounded-lg border border-verdict-wa/40 bg-verdict-wa/10 px-5 py-3.5 text-sm text-verdict-wa">
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>
            Player profile row missing. Run supabase/02_rls.sql in Supabase SQL
            Editor and refresh.
          </span>
        </div>
      ) : !typedProfile.leetcode_verified ? (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-strong bg-surface px-5 py-3.5 text-sm text-muted">
          <span>
            {typedProfile.leetcode_username
              ? `Handle "${typedProfile.leetcode_username}" saved. Verify your LeetCode handle via bio token in Profile to start dueling.`
              : "Set and verify your LeetCode handle via bio token in Profile to start dueling."}
          </span>
          <Link
            href="/profile?tab=settings"
            className="rounded-md bg-elevated px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors duration-150 hover:bg-border-subtle"
          >
            Verify in profile
          </Link>
        </div>
      ) : null}

      <div className="mt-7 grid gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <QuickMatchCard />
          <OpponentSearch />
        </div>
        <div className="lg:col-span-4">
          <ChallengeCenter />
        </div>
      </div>
    </div>
  );
}
