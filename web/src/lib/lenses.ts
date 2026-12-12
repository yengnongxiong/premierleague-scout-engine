/**
 * Map lenses (ADR-0003): each recolours club territories by one real metric, like the lenses
 * in a Civilization game. The value is always printed on the club's banner too, so colour is
 * never the only signal.
 */
import type { Schemas } from "../api/client";
import { formatEurMillions, formatInteger, formatPer90 } from "./format";

export type Club = Schemas["ClubMapOut"];

export interface Lens {
  id: string;
  label: string;
  /** One line shown under the legend. */
  description: string;
  /** Number behind the colour and the banner badge; null = Not available. */
  value: (club: Club) => number | null;
  /** Banner badge text. */
  badge: (club: Club) => string;
  /** Larger values are better (or, for "need", more urgent). */
  higherIsBetter: boolean;
  lowLabel: string;
  highLabel: string;
}

function kpi(club: Club, id: string) {
  return club.kpis.find((k) => k.kpi === id) ?? null;
}

function kpiLens(
  lensId: string,
  id: string,
  label: string,
  description: string,
  better: string,
): Lens {
  return {
    id: lensId,
    label,
    description,
    // Percentile is 0-100 with higher always better, so the colour reads the same way for
    // "xG against", where a lower raw value is better.
    value: (c) => kpi(c, id)?.percentile ?? null,
    badge: (c) => {
      const k = kpi(c, id);
      return k ? formatPer90(k.value) : "–";
    },
    higherIsBetter: true,
    lowLabel: "Weaker",
    highLabel: better,
  };
}

export const TERRITORY: Lens = {
  id: "territory",
  label: "Territory",
  description:
    "Each club's colour claims the land nearest its stadium. Banners show league position.",
  value: () => null,
  badge: (c) => (c.table ? `#${c.table.position}` : "–"),
  higherIsBetter: true,
  lowLabel: "",
  highLabel: "",
};

export const LENSES: Lens[] = [
  TERRITORY,
  {
    id: "table",
    label: "League table",
    description: "Points from this season's results (FPL).",
    value: (c) => c.table?.points ?? null,
    badge: (c) => (c.table ? `${c.table.points} pts` : "–"),
    higherIsBetter: true,
    lowLabel: "Fewer points",
    highLabel: "More points",
  },
  kpiLens(
    "attack",
    "xg_p90",
    "Attack",
    "Expected goals for per 90 (Understat), shaded by league percentile.",
    "More chances",
  ),
  kpiLens(
    "defence",
    "xga_p90",
    "Defence",
    "Expected goals against per 90 (Understat), shaded by league percentile.",
    "Fewer chances allowed",
  ),
  kpiLens(
    "pressing",
    "ppda",
    "Pressing",
    "Passes allowed per defensive action (Understat), shaded by league percentile.",
    "More intense press",
  ),
  {
    id: "crowds",
    label: "Crowds",
    description: "Average home attendance this season (ESPN).",
    value: (c) => c.crowd?.average ?? null,
    badge: (c) => (c.crowd ? formatInteger(c.crowd.average) : "–"),
    higherIsBetter: true,
    lowLabel: "Smaller",
    highLabel: "Bigger",
  },
  {
    id: "value",
    label: "Squad value",
    description:
      "Summed Transfermarkt estimated market value of the players used this season (Gold).",
    value: (c) => c.squad_value?.total_eur ?? null,
    badge: (c) => (c.squad_value ? formatEurMillions(c.squad_value.total_eur) : "–"),
    higherIsBetter: true,
    lowLabel: "Lower",
    highLabel: "Higher",
  },
  {
    id: "need",
    label: "Biggest need",
    description: "Severity of each club's top position-group need (diagnosis engine).",
    value: (c) => c.top_need?.severity ?? null,
    badge: (c) => c.top_need?.position_group ?? "–",
    higherIsBetter: true,
    lowLabel: "Smaller need",
    highLabel: "Bigger need",
  },
];

export function lensById(id: string | null): Lens {
  return LENSES.find((l) => l.id === id) ?? TERRITORY;
}

/** Colour-blind-safe sequential ramp (viridis stops), low → high. */
const RAMP = ["#440154", "#3b528b", "#21918c", "#5ec962", "#fde725"] as const;

function mix(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa
    .map((v, i) => Math.round(v + ((pb[i] ?? v) - v) * t))
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")}`;
}

/** Ramp colour for t in [0, 1]. */
export function rampColour(t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (RAMP.length - 1);
  const i = Math.min(Math.floor(scaled), RAMP.length - 2);
  return mix(RAMP[i] ?? RAMP[0], RAMP[i + 1] ?? RAMP[4], scaled - i);
}

export const RAMP_STOPS = RAMP;

/**
 * Position of each club's value between the league's lowest and highest (0-1), or null when
 * the club has no value. One club with data, or all equal, sits in the middle.
 */
export function lensScale(lens: Lens, clubs: Club[]): Map<number, number | null> {
  const values = clubs.map((c) => lens.value(c));
  const known = values.filter((v): v is number => v !== null);
  const lo = Math.min(...known);
  const hi = Math.max(...known);
  return new Map(
    clubs.map((c, i) => {
      const v = values[i];
      if (v === null || v === undefined) {
        return [c.team_id, null];
      }
      const t = hi > lo ? (v - lo) / (hi - lo) : 0.5;
      return [c.team_id, lens.higherIsBetter ? t : 1 - t];
    }),
  );
}
