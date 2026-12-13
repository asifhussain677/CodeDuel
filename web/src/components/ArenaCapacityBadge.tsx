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

  return (
    <span
      title="Active duels / arena capacity"
      className={`inline-flex items-center rounded-md border bg-surface px-2.5 py-1 font-mono text-xs tabular-nums ${colorClass}`}
    >
      {capacity.active}/{capacity.max} duels
    </span>
  );
}
