export const BASE_RATING = 1200;

export interface RatingTier {
  title: string;
  colorHex: string;
  bandHex: string;
  minElo: number;
  maxElo: number | null;
}

export const RATING_TIERS: readonly RatingTier[] = [
  {
    title: "Unrated",
    colorHex: "#8C8C8C",
    bandHex: "#F2F2F2",
    minElo: 0,
    maxElo: 1099,
  },
  {
    title: "Rookie",
    colorHex: "#6E6E6E",
    bandHex: "#EAEAEA",
    minElo: 1100,
    maxElo: 1299,
  },
  {
    title: "Sparrer",
    colorHex: "#5C6F84",
    bandHex: "#E2E8F0",
    minElo: 1300,
    maxElo: 1449,
  },
  {
    title: "Challenger",
    colorHex: "#1E6B52",
    bandHex: "#D5EFE5",
    minElo: 1450,
    maxElo: 1599,
  },
  {
    title: "Tactician",
    colorHex: "#1D4ED8",
    bandHex: "#DBEAFE",
    minElo: 1600,
    maxElo: 1749,
  },
  {
    title: "Duelist",
    colorHex: "#6D28D9",
    bandHex: "#EDE9FE",
    minElo: 1750,
    maxElo: 1899,
  },
  {
    title: "Vanguard",
    colorHex: "#B45309",
    bandHex: "#FEF3C7",
    minElo: 1900,
    maxElo: 2099,
  },
  {
    title: "Apex",
    colorHex: "#9F1239",
    bandHex: "#FFE4E6",
    minElo: 2100,
    maxElo: null,
  },
] as const;

export function getRatingTier(elo: number): RatingTier {
  const numeric = Number.isFinite(elo) ? elo : BASE_RATING;
  for (let i = RATING_TIERS.length - 1; i >= 0; i -= 1) {
    if (numeric >= RATING_TIERS[i].minElo) {
      return RATING_TIERS[i];
    }
  }
  return RATING_TIERS[0];
}

export function getNextTierProgress(
  elo: number
): { nextTitle: string; pointsNeeded: number } | null {
  const numeric = Number.isFinite(elo) ? elo : BASE_RATING;
  for (const tier of RATING_TIERS) {
    if (numeric < tier.minElo) {
      return {
        nextTitle: tier.title,
        pointsNeeded: tier.minElo - Math.floor(numeric),
      };
    }
  }
  return null;
}
