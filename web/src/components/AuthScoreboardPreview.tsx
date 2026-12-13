export function AuthScoreboardPreview() {
  const problems = [
    {
      slot: "Q1",
      slug: "two-sum",
      diff: "Easy",
      pts: 100,
      p1: { verdict: "AC", time: "03:14" },
      p2: { verdict: "AC", time: "04:08" },
    },
    {
      slot: "Q2",
      slug: "lru-cache",
      diff: "Medium",
      pts: 250,
      p1: { verdict: "AC", time: "16:42" },
      p2: { verdict: "AC", time: "21:55" },
    },
    {
      slot: "Q3",
      slug: "word-ladder-ii",
      diff: "Hard",
      pts: 500,
      p1: { verdict: "AC", time: "34:19" },
      p2: { verdict: "WA", time: "38:02" },
    },
  ] as const;

  return (
    <div className="hidden lg:block rounded-lg border border-border-subtle bg-surface">
      <div className="flex items-center justify-between border-b border-border-subtle px-4 py-2.5 font-mono text-xs">
        <div className="flex items-center gap-2 text-muted">
          <span className="text-primary font-semibold">DUEL #4092</span>
          <span>·</span>
          <span className="tabular-nums">45:00</span>
          <span>·</span>
          <span className="text-amber-accent">RATED</span>
        </div>
        <span className="tabular-nums font-semibold text-verdict-ac">
          3/3 · +18 ELO
        </span>
      </div>

      <div className="grid grid-cols-2 divide-x divide-border-subtle border-b border-border-subtle">
        <div className="flex items-center justify-between px-4 py-3">
          <div>
            <div className="font-mono text-xs font-semibold text-primary">
              @k_lin
            </div>
            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-muted">
              1542 <span className="text-verdict-ac">(+18)</span>
            </div>
          </div>
          <div className="font-mono text-lg font-semibold tabular-nums text-primary">
            850
          </div>
        </div>

        <div className="flex items-center justify-between px-4 py-3">
          <div>
            <div className="font-mono text-xs font-semibold text-muted">
              @m_chen
            </div>
            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-muted">
              1518 <span className="text-verdict-wa">(-18)</span>
            </div>
          </div>
          <div className="font-mono text-lg font-semibold tabular-nums text-muted">
            350
          </div>
        </div>
      </div>

      <div className="grid grid-cols-12 border-b border-border-subtle bg-canvas/40 px-4 py-2 font-mono text-[11px] uppercase tracking-wider text-muted">
        <div className="col-span-5">Problem</div>
        <div className="col-span-2 text-right">Pts</div>
        <div className="col-span-2 text-right">@k_lin</div>
        <div className="col-span-3 text-right">@m_chen</div>
      </div>

      <div className="divide-y divide-border-subtle">
        {problems.map((row) => (
          <div
            key={row.slot}
            className="grid h-12 grid-cols-12 items-center px-4 font-mono text-xs"
          >
            <div className="col-span-5 flex items-center gap-2 truncate">
              <span className="text-muted">{row.slot}</span>
              <span className="truncate text-primary">{row.slug}</span>
              <span className="text-[11px] text-muted">{row.diff}</span>
            </div>
            <div className="col-span-2 text-right tabular-nums text-muted">
              {row.pts}
            </div>
            <div className="col-span-2 text-right tabular-nums">
              <span
                className={
                  row.p1.verdict === "AC"
                    ? "text-verdict-ac"
                    : "text-verdict-wa"
                }
              >
                {row.p1.verdict}
              </span>{" "}
              <span className="text-muted">{row.p1.time}</span>
            </div>
            <div className="col-span-3 text-right tabular-nums">
              <span
                className={
                  row.p2.verdict === "AC"
                    ? "text-verdict-ac"
                    : "text-verdict-wa"
                }
              >
                {row.p2.verdict}
              </span>{" "}
              <span className="text-muted">{row.p2.time}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-border-subtle px-4 py-2.5 font-mono text-[11px] text-muted">
        Verdicts polled directly from LeetCode · Tie-break by earliest last AC
      </div>
    </div>
  );
}
