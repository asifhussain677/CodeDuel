"use client";

import { useEffect, useState } from "react";
import { engineFetch } from "@/lib/engine";

interface HealthCapacityPayload {
  activeMatches?: number;
  maxActiveMatches?: number;
}

export function ArenaCapacityBadge() {
  const [capacity, setCapacity] = useState<{
    active: number;
    max: number;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadCapacity() {
      const res = await engineFetch<HealthCapacityPayload>("/api/health");
      if (cancelled || !res.ok || !res.data) return;
      const active = res.data.activeMatches;
      const max = res.data.maxActiveMatches;
      if (typeof active === "number" && typeof max === "number" && max > 0) {
        setCapacity({ active, max });
      }
    }

    void loadCapacity();
    const timer = setInterval(() => {
      void loadCapacity();
    }, 30_000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  if (!capacity) {
    return null;
  }

  const ratio = capacity.active / capacity.max;
  const colorClass =
    capacity.active >= capacity.max
      ? "text-verdict-wa border-verdict-wa/40"
      : ratio >= 0.8
      ? "text-amber-accent border-amber-accent/40"
      : "text-muted border-border-subtle";
  const dotClass =
    capacity.active >= capacity.max
      ? "bg-verdict-wa"
      : ratio >= 0.8
      ? "bg-amber-accent"
      : "bg-muted";

  return (
    <span
      title="Active duels / arena capacity"
      className={`inline-flex items-center gap-2 rounded-md border bg-canvas px-3 py-1.5 font-mono text-xs tabular-nums sm:text-[13px] ${colorClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
      {capacity.active}/{capacity.max} duels
    </span>
  );
}
