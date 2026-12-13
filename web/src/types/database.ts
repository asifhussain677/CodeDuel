export type Difficulty = "Easy" | "Medium" | "Hard";

export interface Profile {
  id: string;
  username: string;
  avatar_url: string | null;
  bio: string;
  leetcode_username: string | null;
  leetcode_verified: boolean;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  created_at: string;
  updated_at: string;
}

export interface LeetCodeVerification {
  user_id: string;
  leetcode_username: string;
  code: string;
  expires_at: string;
  created_at: string;
}

export interface Challenge {
  id: string;
  challenger_id: string;
  opponent_id: string;
  difficulties: [Difficulty, Difficulty, Difficulty];
  duration_minutes: number;
  status: "pending" | "accepted" | "declined" | "cancelled" | "expired";
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface MatchProblem {
  slot: 1 | 2 | 3;
  title: string;
  title_slug: string;
  difficulty: Difficulty;
  points: number;
  url: string;
}

export interface Match {
  id: string;
  challenge_id: string | null;
  player1_id: string;
  player2_id: string;
  problems: MatchProblem[];
  duration_minutes: number;
  status: "active" | "completed" | "cancelled";
  started_at: string;
  ends_at: string;
  ended_at: string | null;
  winner_id: string | null;
  is_draw: boolean;
  end_reason: "all_solved" | "timeout" | "forfeit" | "cancelled" | null;
  player1_score: number;
  player2_score: number;
  player1_rating_before: number;
  player2_rating_before: number;
  player1_rating_after: number | null;
  player2_rating_after: number | null;
  created_at: string;
  updated_at: string;
}

export interface MatchSolve {
  id: string;
  match_id: string;
  user_id: string;
  problem_slug: string;
  slot: 1 | 2 | 3;
  points: number;
  leetcode_submission_id: string;
  solved_at: string;
  created_at: string;
}

export interface Blog {
  id: string;
  author_id: string;
  title: string;
  content: string;
  company: string | null;
  role: string | null;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface BlogComment {
  id: string;
  blog_id: string;
  author_id: string;
  content: string;
  created_at: string;
  updated_at: string;
}
