import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUserMatchHistory } from "@/lib/queries/profile";
import { ProfileView } from "@/components/ProfileView";
import type { Profile } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function PublicProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const supabase = await createClient();

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .ilike("username", username)
    .maybeSingle();

  if (!profile) {
    notFound();
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const typedProfile = profile as Profile;
  const isOwnProfile = user?.id === typedProfile.id;

  const h2hPromise =
    user && !isOwnProfile
      ? supabase
          .from("matches")
          .select("winner_id, is_draw")
          .eq("status", "completed")
          .or(
            `and(player1_id.eq.${user.id},player2_id.eq.${typedProfile.id}),and(player1_id.eq.${typedProfile.id},player2_id.eq.${user.id})`
          )
      : Promise.resolve({ data: null });

  const [matches, { data: h2hRows }] = await Promise.all([
    getUserMatchHistory(typedProfile.id),
    h2hPromise,
  ]);

  let h2h: { wins: number; losses: number; draws: number } | null = null;
  if (user && h2hRows && h2hRows.length > 0) {
    let wins = 0;
    let losses = 0;
    let draws = 0;
    for (const row of h2hRows as Array<{
      winner_id: string | null;
      is_draw: boolean;
    }>) {
      if (row.is_draw) {
        draws += 1;
      } else if (row.winner_id === user.id) {
        wins += 1;
      } else {
        losses += 1;
      }
    }
    if (wins + losses + draws > 0) {
      h2h = { wins, losses, draws };
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <ProfileView
        profile={typedProfile}
        matches={matches}
        isOwnProfile={isOwnProfile}
        h2h={h2h}
      />
    </div>
  );
}
