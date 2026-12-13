import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserWithProfile } from "@/lib/queries/auth";
import { DuelRoomClient } from "@/components/DuelRoomClient";
import type { Match, MatchSolve, Profile } from "@/types/database";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function DuelRoomPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!UUID_REGEX.test(id)) {
    notFound();
  }

  const { user } = await getCurrentUserWithProfile();
  if (!user) {
    redirect(`/login?next=/duel/${id}`);
  }

  const supabase = await createClient();
  const [{ data: matchData }, { data: solvesData }] = await Promise.all([
    supabase.from("matches").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("match_solves")
      .select("*")
      .eq("match_id", id)
      .order("solved_at", { ascending: true }),
  ]);

  if (!matchData) {
    notFound();
  }

  const match = matchData as Match;
  const { data: profilesData } = await supabase
    .from("profiles")
    .select("*")
    .in("id", [match.player1_id, match.player2_id]);

  const profiles = (profilesData ?? []) as Profile[];
  const player1 = profiles.find((p) => p.id === match.player1_id);
  const player2 = profiles.find((p) => p.id === match.player2_id);

  if (!player1 || !player2) {
    notFound();
  }

  return (
    <DuelRoomClient
      initialMatch={match}
      initialSolves={(solvesData ?? []) as MatchSolve[]}
      player1={player1}
      player2={player2}
      currentUserId={user.id}
      initialServerNow={new Date().toISOString()}
    />
  );
}
