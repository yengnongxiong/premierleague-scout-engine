/**
 * Geometry for the league map (ADR-0003): a Civilization-style hex grid over Great Britain,
 * with each land hex claimed by the nearest club's stadium.
 *
 * Everything here is pure and works in kilometres on a simple equirectangular projection
 * centred on Britain, which is accurate to a few percent at this scale and keeps hexes regular.
 */

export type LonLat = readonly [number, number];
export type Ring = readonly LonLat[];

export interface Region {
  name: string;
  /** England, Scotland, Wales, Northern Ireland, Isle of Man (vs. neighbouring countries). */
  home: boolean;
  rings: Ring[];
}

export interface Point {
  x: number;
  y: number;
}

export interface Hex extends Point {
  col: number;
  row: number;
  region: string;
  home: boolean;
  /** Index of the claiming site, or -1 when unclaimed (too far from every stadium). */
  owner: number;
}

const KM_PER_DEGREE = 111.32;
const LAT_REF = 54.5;
const COS_REF = Math.cos((LAT_REF * Math.PI) / 180);

/** Map extent: Britain and Ireland, Cornwall to Orkney. */
export const BOUNDS = { west: -11, east: 2.6, south: 49.8, north: 59.2 } as const;

/** Circumradius of a hex in km (pointy-top). */
export const HEX_RADIUS_KM = 7;

/** A stadium claims land hexes up to this far away; beyond is unclaimed wilderness. */
export const MAX_CLAIM_KM = 70;

export function project([lon, lat]: LonLat): Point {
  return {
    x: (lon - BOUNDS.west) * KM_PER_DEGREE * COS_REF,
    y: (BOUNDS.north - lat) * KM_PER_DEGREE,
  };
}

export function unproject({ x, y }: Point): LonLat {
  return [x / (KM_PER_DEGREE * COS_REF) + BOUNDS.west, BOUNDS.north - y / KM_PER_DEGREE];
}

export const EXTENT: Point = project([BOUNDS.east, BOUNDS.south]);

/** Ray casting; points exactly on an edge may fall either way, which is fine for hex centres. */
export function inRing([lon, lat]: LonLat, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi = 0, yi = 0] = ring[i] ?? [];
    const [xj = 0, yj = 0] = ring[j] ?? [];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

interface Box {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
}

function box(ring: Ring): Box {
  const lons = ring.map((p) => p[0]);
  const lats = ring.map((p) => p[1]);
  return {
    minLon: Math.min(...lons),
    maxLon: Math.max(...lons),
    minLat: Math.min(...lats),
    maxLat: Math.max(...lats),
  };
}

/** Centre of hex (col, row) in an odd-row-offset pointy-top grid. */
export function hexCentre(col: number, row: number, r = HEX_RADIUS_KM): Point {
  const w = Math.sqrt(3) * r;
  return { x: col * w + (row % 2 === 1 ? w / 2 : 0), y: row * 1.5 * r };
}

/** The six corners of a pointy-top hex, clockwise from the top. */
export function hexCorners({ x, y }: Point, r = HEX_RADIUS_KM): Point[] {
  return Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI / 3) * i - Math.PI / 2;
    return { x: x + r * Math.cos(angle), y: y + r * Math.sin(angle) };
  });
}

/** Neighbour offsets for odd-row-offset grids, in the same order as the hex's edges. */
function neighbours(col: number, row: number): [number, number][] {
  const odd = row % 2 === 1;
  // Edge i joins corner i and i+1; corner 0 is the top, so edge 0 faces up-right.
  return [
    [odd ? col + 1 : col, row - 1],
    [col + 1, row],
    [odd ? col + 1 : col, row + 1],
    [odd ? col : col - 1, row + 1],
    [col - 1, row],
    [odd ? col : col - 1, row - 1],
  ];
}

/** Land hexes of every region inside the map extent, unclaimed. */
export function landHexes(regions: Region[], r = HEX_RADIUS_KM): Hex[] {
  const shapes = regions.flatMap((region) =>
    region.rings.map((ring) => ({ region, ring, box: box(ring) })),
  );
  const cols = Math.ceil(EXTENT.x / (Math.sqrt(3) * r));
  const rows = Math.ceil(EXTENT.y / (1.5 * r));
  const out: Hex[] = [];
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= cols; col++) {
      const centre = hexCentre(col, row, r);
      const [lon, lat] = unproject(centre);
      const hit = shapes.find(
        (s) =>
          lon >= s.box.minLon &&
          lon <= s.box.maxLon &&
          lat >= s.box.minLat &&
          lat <= s.box.maxLat &&
          inRing([lon, lat], s.ring),
      );
      if (hit) {
        out.push({
          ...centre,
          col,
          row,
          region: hit.region.name,
          home: hit.region.home,
          owner: -1,
        });
      }
    }
  }
  return out;
}

/**
 * Give each home-nation hex to its nearest site within `maxKm` (a Voronoi partition, like
 * Civilization's city borders). Neighbouring countries stay unclaimed.
 */
export function claim(hexes: Hex[], sites: Point[], maxKm = MAX_CLAIM_KM): Hex[] {
  return hexes.map((hex) => {
    if (!hex.home) {
      return { ...hex, owner: -1 };
    }
    let best = -1;
    let bestDistance = maxKm;
    sites.forEach((site, i) => {
      const d = Math.hypot(site.x - hex.x, site.y - hex.y);
      if (d <= bestDistance) {
        best = i;
        bestDistance = d;
      }
    });
    return { ...hex, owner: best };
  });
}

/**
 * SVG path of the outline of each owner's territory: every hex edge whose neighbour has a
 * different owner (or is sea). Returns owner → path data.
 */
export function borderPaths(hexes: Hex[], r = HEX_RADIUS_KM): Map<number, string> {
  const at = new Map(hexes.map((h) => [`${h.col},${h.row}`, h]));
  const parts = new Map<number, string[]>();
  for (const hex of hexes) {
    if (hex.owner < 0) {
      continue;
    }
    const corners = hexCorners(hex, r);
    neighbours(hex.col, hex.row).forEach(([c, rw], i) => {
      if (at.get(`${c},${rw}`)?.owner === hex.owner) {
        return;
      }
      const a = corners[i];
      const b = corners[(i + 1) % 6];
      if (!a || !b) {
        return;
      }
      const list = parts.get(hex.owner) ?? [];
      list.push(`M${a.x.toFixed(2)},${a.y.toFixed(2)}L${b.x.toFixed(2)},${b.y.toFixed(2)}`);
      parts.set(hex.owner, list);
    });
  }
  return new Map([...parts].map(([owner, list]) => [owner, list.join("")]));
}

/** Polygon `points` attribute for a hex. */
export function hexPoints(centre: Point, r = HEX_RADIUS_KM): string {
  return hexCorners(centre, r)
    .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
    .join(" ");
}

/** Label anchor for a region: centre of the bounding box of its largest ring. */
export function regionAnchor(region: Region): Point | null {
  const largest = [...region.rings].sort((a, b) => b.length - a.length)[0];
  if (!largest) {
    return null;
  }
  const b = box(largest);
  return project([(b.minLon + b.maxLon) / 2, (b.minLat + b.maxLat) / 2]);
}

export interface Label extends Point {
  width: number;
  height: number;
}

/**
 * Nudge labels (screen pixels, anchored at their centre) apart vertically so none overlap,
 * keeping each as close to its anchor as possible. Greedy top-to-bottom; fine for 20 clubs.
 * Returns the new y for each label, in input order.
 */
export function spreadLabels(labels: Label[], gap = 2): number[] {
  const order = labels.map((l, i) => ({ ...l, i })).sort((a, b) => a.y - b.y || a.x - b.x);
  const placed: { x: number; y: number; width: number; height: number }[] = [];
  const out = new Array<number>(labels.length);
  for (const label of order) {
    let y = label.y;
    for (let moved = true; moved;) {
      moved = false;
      for (const p of placed) {
        const overlapX = Math.abs(p.x - label.x) < (p.width + label.width) / 2 + gap;
        const overlapY = Math.abs(p.y - y) < (p.height + label.height) / 2 + gap;
        const below = p.y + (p.height + label.height) / 2 + gap;
        // Only a strict move counts: rounding can leave a just-pushed label "touching" p.
        if (overlapX && overlapY && below > y) {
          y = below;
          moved = true;
        }
      }
    }
    placed.push({ x: label.x, y, width: label.width, height: label.height });
    out[label.i] = y;
  }
  return out;
}
