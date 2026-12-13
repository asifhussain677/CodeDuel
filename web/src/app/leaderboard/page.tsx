import { createClient } from "@/lib/supabase/server";
import { getCurrentUserWithProfile } from "@/lib/queries/auth";
import { LeaderboardClient } from "@/components/LeaderboardClient";
import type { Profile } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function LeaderboardPage() {
  const supabase = await createClient();
  const [{ profile }, { data: rows }] = await Promise.all([
    getCurrentUserWithProfile(),
    supabase
      .from("profiles")
      .select("*")
      .order("rating", { ascending: false })
      .order("wins", { ascending: false })
      .order("created_at", { ascending: true })
      .limit(100),
  ]);

  const players = (rows ?? []) as Profile[];
  let currentRank: number | null = null;

  if (profile) {
    const idx = players.findIndex((p) => p.id === profile.id);
    if (idx !== -1) {
      currentRank = idx + 1;
    } else {
      const { count } = await supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .gt("rating", profile.rating);
      currentRank = (count ?? 0) + 1;
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <LeaderboardClient
        players={players}
        currentProfile={profile}
        currentRank={currentRank}
      />
    </div>
  );
}
