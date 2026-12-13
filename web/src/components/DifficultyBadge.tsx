import type { Difficulty } from "@/types/database";

export { DIFFICULTY_POINTS, formatCountdown } from "@/lib/scoring";

const DIFFICULTY_STYLES: Record<Difficulty, string> = {
  Easy: "border-verdict-ac/30 bg-verdict-ac/10 text-verdict-ac",
  Medium: "border-amber-accent/35 bg-amber-accent/10 text-amber-accent",
  Hard: "border-verdict-wa/35 bg-verdict-wa/10 text-verdict-wa",
};

export function DifficultyBadge({
  difficulty,
  slot,
}: {
  difficulty: Difficulty;
  slot?: number;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-medium ${DIFFICULTY_STYLES[difficulty]}`}
    >
      {slot !== undefined && <span className="text-muted">Q{slot}</span>}
      {difficulty}
    </span>
  );
}
