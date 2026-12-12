import { describe, expect, it } from "vitest";

import { leagueMap } from "../test/data.synthetic";
import { LENSES, TERRITORY, lensById, lensScale, rampColour } from "./lenses";

describe("lenses", () => {
  it("falls back to Territory for unknown ids", () => {
    expect(lensById("nope")).toBe(TERRITORY);
    expect(lensById("attack").label).toBe("Attack");
    expect(new Set(LENSES.map((l) => l.id)).size).toBe(LENSES.length);
  });

  it("scales known values between the league's lowest and highest; missing stays null", () => {
    const crowds = lensById("crowds");
    const clubs = leagueMap.clubs;
    const scale = lensScale(crowds, clubs);
    expect(scale.get(1)).toBe(0.5); // the only club with a crowd sits mid-scale
    expect(scale.get(2)).toBeNull();
    const [rovers, town] = clubs;
    if (!rovers || !town) {
      throw new Error("synthetic map needs two clubs");
    }
    const crowd = { average: 15000, matches: 2, source: "espn", as_of: null };
    const both = [rovers, { ...town, crowd }];
    const twoScale = lensScale(crowds, both);
    expect(twoScale.get(1)).toBe(1);
    expect(twoScale.get(2)).toBe(0);
  });

  it("ramps from the first to the last stop", () => {
    expect(rampColour(0)).toBe("#440154");
    expect(rampColour(1)).toBe("#fde725");
    expect(rampColour(-3)).toBe("#440154");
  });
});
