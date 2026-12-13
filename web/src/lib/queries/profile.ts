import { createClient } from "@/lib/supabase/server";
import type { Match, MatchSolve, Profile } from "@/types/database";

export type MatchSolveSummary = Pick<
  MatchSolve,
  "match_id" | "slot" | "problem_slug" | "points" | "solved_at"
>;

export interface MatchWithOpponent extends Match {
  opponent: Pick<Profile, "id" | "username" | "avatar_url" | "rating"> | null;
  mySolves: MatchSolveSummary[];
}

export async function getUserMatchHistory(
  userId: string,
  limit = 25
): Promise<MatchWithOpponent[]> {
  const supabase = await createClient();

  const { data: matches } = await supabase
    .from("matches")
    .select("*")
    .or(`player1_id.eq.${userId},player2_id.eq.${userId}`)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (!matches || matches.length === 0) {
    return [];
  }

  const typedMatches = matches as Match[];
  const matchIds = typedMatches.map((m) => m.id);
  const opponentIds = Array.from(
    new Set(
      typedMatches.map((m) =>
        m.player1_id === userId ? m.player2_id : m.player1_id
      )
    )
  );

  const [{ data: opponents }, { data: solvesData }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, username, avatar_url, rating")
      .in("id", opponentIds),
    supabase
      .from("match_solves")
      .select("match_id, slot, problem_slug, points, solved_at")
      .eq("user_id", userId)
      .in("match_id", matchIds),
  ]);

  const opponentMap = new Map(
    (
      (opponents ?? []) as Pick<
        Profile,
        "id" | "username" | "avatar_url" | "rating"
      >[]
    ).map((p) => [p.id, p])
  );

  const solvesByMatch = new Map<string, MatchSolveSummary[]>();
  for (const solve of (solvesData ?? []) as MatchSolveSummary[]) {
    const existing = solvesByMatch.get(solve.match_id) ?? [];
    existing.push(solve);
    solvesByMatch.set(solve.match_id, existing);
  }

  return typedMatches.map((match) => {
    const opponentId =
      match.player1_id === userId ? match.player2_id : match.player1_id;
    return {
      ...match,
      opponent: opponentMap.get(opponentId) ?? null,
      mySolves: solvesByMatch.get(match.id) ?? [],
    };
  });
}
