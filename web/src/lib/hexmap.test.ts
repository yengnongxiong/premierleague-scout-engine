import { describe, expect, it } from "vitest";

import {
  BOUNDS,
  borderPaths,
  claim,
  hexCentre,
  inRing,
  landHexes,
  project,
  spreadLabels,
  unproject,
} from "./hexmap";
import type { Region } from "./hexmap";

const SQUARE: Region = {
  name: "Square",
  home: true,
  rings: [
    [
      [-2, 52],
      [0, 52],
      [0, 54],
      [-2, 54],
      [-2, 52],
    ],
  ],
};

describe("projection", () => {
  it("round-trips and puts the north-west corner at the origin", () => {
    expect(project([BOUNDS.west, BOUNDS.north])).toEqual({ x: 0, y: 0 });
    const [lon, lat] = unproject(project([-1.5, 53.2]));
    expect(lon).toBeCloseTo(-1.5, 9);
    expect(lat).toBeCloseTo(53.2, 9);
  });
});

describe("inRing", () => {
  it("tells inside from outside", () => {
    const ring = SQUARE.rings[0] ?? [];
    expect(inRing([-1, 53], ring)).toBe(true);
    expect(inRing([1, 53], ring)).toBe(false);
  });
});

describe("hex grid", () => {
  it("offsets odd rows by half a hex", () => {
    const even = hexCentre(0, 0, 10);
    const odd = hexCentre(0, 1, 10);
    expect(odd.x - even.x).toBeCloseTo((Math.sqrt(3) * 10) / 2);
    expect(odd.y - even.y).toBeCloseTo(15);
  });

  it("keeps only land hexes and gives each to the nearest stadium within range", () => {
    const hexes = landHexes([SQUARE]);
    expect(hexes.length).toBeGreaterThan(100);
    const west = project([-1.8, 53]);
    const east = project([-0.2, 53]);
    const claimed = claim(hexes, [west, east], 50);
    for (const h of claimed.filter((x) => x.owner >= 0)) {
      const dWest = Math.hypot(h.x - west.x, h.y - west.y);
      const dEast = Math.hypot(h.x - east.x, h.y - east.y);
      expect(h.owner).toBe(dWest <= dEast ? 0 : 1);
      expect(Math.min(dWest, dEast)).toBeLessThanOrEqual(50);
    }
    expect(claimed.some((h) => h.owner === -1)).toBe(true); // corners are out of range
    const borders = borderPaths(claimed);
    expect([...borders.keys()].sort()).toEqual([0, 1]);
  });

  it("never claims land in neighbouring countries", () => {
    const foreign = landHexes([{ ...SQUARE, home: false }]);
    expect(claim(foreign, [project([-1, 53])]).every((h) => h.owner === -1)).toBe(true);
  });
});

describe("spreadLabels", () => {
  it("separates overlapping labels and leaves distant ones alone", () => {
    const ys = spreadLabels([
      { x: 100, y: 100, width: 60, height: 20 },
      { x: 105, y: 101, width: 60, height: 20 },
      { x: 500, y: 100, width: 60, height: 20 },
    ]);
    expect(ys[0]).toBe(100);
    expect(ys[1]).toBeGreaterThanOrEqual(122);
    expect(ys[2]).toBe(100);
  });

  it("terminates when many labels share one spot (London)", () => {
    const labels = Array.from({ length: 20 }, (_, i) => ({
      x: 300.1 + i * 0.37,
      y: 200.3 + i * 0.11,
      width: 70,
      height: 20,
    }));
    const ys = spreadLabels(labels);
    const sorted = [...ys].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) {
      expect((sorted[i] ?? 0) - (sorted[i - 1] ?? 0)).toBeGreaterThanOrEqual(20);
    }
  });
});
