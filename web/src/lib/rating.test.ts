import { describe, expect, it } from "vitest";
import {
  BASE_RATING,
  RATING_TIERS,
  getNextTierProgress,
  getRatingTier,
} from "./rating";

describe("getRatingTier", () => {
  it("uses 1200 as BASE_RATING inside Rookie", () => {
    expect(BASE_RATING).toBe(1200);
    expect(getRatingTier(BASE_RATING).title).toBe("Rookie");
    expect(RATING_TIERS).toHaveLength(8);
  });

  it("maps every custom duel tier boundary accurately", () => {
    expect(getRatingTier(1099).title).toBe("Unrated");
    expect(getRatingTier(1100).title).toBe("Rookie");
    expect(getRatingTier(1299).title).toBe("Rookie");
    expect(getRatingTier(1300).title).toBe("Sparrer");
    expect(getRatingTier(1450).title).toBe("Challenger");
    expect(getRatingTier(1600).title).toBe("Tactician");
    expect(getRatingTier(1750).title).toBe("Duelist");
    expect(getRatingTier(1900).title).toBe("Vanguard");
    expect(getRatingTier(2099).title).toBe("Vanguard");
    expect(getRatingTier(2100).title).toBe("Apex");
  });
});

describe("getNextTierProgress", () => {
  it("returns points needed to reach the next tier and null at Apex", () => {
    expect(getNextTierProgress(1200)).toEqual({
      nextTitle: "Sparrer",
      pointsNeeded: 100,
    });
    expect(getNextTierProgress(2099)).toEqual({
      nextTitle: "Apex",
      pointsNeeded: 1,
    });
    expect(getNextTierProgress(2100)).toBeNull();
    expect(getNextTierProgress(2400)).toBeNull();
  });
});
