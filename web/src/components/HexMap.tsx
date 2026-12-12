import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";

import ukMap from "../assets/uk-map.json";
import {
  EXTENT,
  borderPaths,
  claim,
  hexPoints,
  landHexes,
  project,
  regionAnchor,
  spreadLabels,
} from "../lib/hexmap";
import type { Hex, LonLat, Point, Region } from "../lib/hexmap";
import { lensScale, rampColour } from "../lib/lenses";
import type { Club, Lens } from "../lib/lenses";

/** Natural Earth outlines, converted once to typed regions. */
const REGIONS: Region[] = ukMap.regions.map((r) => ({
  name: r.name,
  home: r.home,
  rings: r.rings.map((ring) => ring.map(([lon = 0, lat = 0]): LonLat => [lon, lat])),
}));
const HEXES: Hex[] = landHexes(REGIONS);

const SEA = "#0b2236";
const LAND = "#5f6f3e";
const FOREIGN = "#3a4636";
const GOLD = "#f2c14e";
const NO_DATA = "#6b7280";
const BANNER_H = 20;
const CHAR_W = 7;

export interface View {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Opening view: England and Wales, where every Premier League club plays. */
const FROM = project([-6.4, 55.9]);
const TO = project([2.1, 49.9]);
const HOME_VIEW: View = { x: FROM.x, y: FROM.y, w: TO.x - FROM.x, h: TO.y - FROM.y };
const LONDON = project([-0.14, 51.5]);
const MIN_W = 40;
const MAX_W = EXTENT.x * 1.2;

function zoomed(view: View, factor: number, at: Point): View {
  const w = Math.max(MIN_W, Math.min(MAX_W, view.w * factor));
  const k = w / view.w;
  const h = view.h * k;
  return { x: at.x - (at.x - view.x) * k, y: at.y - (at.y - view.y) * k, w, h };
}

const HexLayer = memo(function HexLayer({
  hexes,
  fills,
  opacity,
}: {
  hexes: Hex[];
  fills: Map<number, string>;
  opacity: number;
}) {
  return (
    <g>
      {hexes.map((h) => (
        <polygon
          key={`${h.col},${h.row}`}
          points={hexPoints(h)}
          fill={h.home ? LAND : FOREIGN}
          stroke="#00000026"
          strokeWidth={0.6}
        />
      ))}
      {hexes.map((h) => {
        const fill = h.owner >= 0 ? fills.get(h.owner) : undefined;
        return fill ? (
          <polygon
            key={`t${h.col},${h.row}`}
            points={hexPoints(h)}
            fill={fill}
            fillOpacity={opacity}
            stroke="#00000022"
            strokeWidth={0.6}
          />
        ) : null;
      })}
    </g>
  );
});

/**
 * Civilization-style UK map: land hexes claimed by the nearest stadium, a city banner per
 * club, lenses that recolour territories, and zoom/pan by wheel, drag, buttons or keyboard.
 */
export function HexMap({
  clubs,
  lens,
  selectedId,
  onSelect,
}: {
  clubs: Club[];
  lens: Lens;
  selectedId: number | null;
  onSelect: (teamId: number) => void;
}) {
  const [view, setView] = useState<View>(HOME_VIEW);
  const [size, setSize] = useState({ w: 1000, h: 700 });
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean } | null>(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0) {
        setSize({ w: entry.contentRect.width, h: entry.contentRect.height });
      }
    });
    observer.observe(svg);
    return () => {
      observer.disconnect();
    };
  }, []);

  // km per screen pixel, as `preserveAspectRatio="xMidYMid meet"` scales the view box.
  const kpp = Math.max(view.w / size.w, view.h / size.h);
  const offset = { x: (size.w - view.w / kpp) / 2, y: (size.h - view.h / kpp) / 2 };
  const toKm = useCallback(
    (px: number, py: number): Point => ({
      x: view.x + (px - offset.x) * kpp,
      y: view.y + (py - offset.y) * kpp,
    }),
    [view, kpp, offset.x, offset.y],
  );

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) {
      return;
    }
    // A native listener so the page doesn't scroll while zooming the map.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      const at = toKm(e.clientX - rect.left, e.clientY - rect.top);
      setView((v) => zoomed(v, e.deltaY > 0 ? 1.15 : 1 / 1.15, at));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      svg.removeEventListener("wheel", onWheel);
    };
  }, [toKm]);

  const placed = useMemo(
    () =>
      clubs.flatMap((club) =>
        club.venue ? [{ club, at: project([club.venue.lon, club.venue.lat]) }] : [],
      ),
    [clubs],
  );
  const hexes = useMemo(
    () =>
      claim(
        HEXES,
        placed.map((p) => p.at),
      ),
    [placed],
  );
  const borders = useMemo(() => borderPaths(hexes), [hexes]);
  const scale = useMemo(() => lensScale(lens, clubs), [lens, clubs]);
  const colourOf = useCallback(
    (club: Club): string => {
      if (lens.id === "territory") {
        return club.color ?? NO_DATA;
      }
      const t = scale.get(club.team_id);
      return t === null || t === undefined ? NO_DATA : rampColour(t);
    },
    [lens, scale],
  );
  const fills = useMemo(
    () => new Map(placed.map((p, i) => [i, colourOf(p.club)])),
    [placed, colourOf],
  );

  // Banners keep a constant on-screen size and are nudged apart where clubs crowd (London).
  const banners = placed.map(({ club, at }) => {
    const badge = lens.badge(club);
    const name = club.short_name ?? club.name;
    const width = 26 + badge.length * CHAR_W + name.length * CHAR_W;
    return {
      club,
      at,
      badge,
      name,
      width,
      x: (at.x - view.x) / kpp + offset.x,
      y: (at.y - view.y) / kpp + offset.y - 18,
    };
  });
  const ys = spreadLabels(
    banners.map((b) => ({ x: b.x, y: b.y, width: b.width, height: BANNER_H })),
  );

  const pan = (dx: number, dy: number) => {
    setView((v) => ({ ...v, x: v.x + dx * v.w, y: v.y + dy * v.h }));
  };
  const centreOn = (p: Point, w: number) => {
    setView(() => {
      const h = (w * HOME_VIEW.h) / HOME_VIEW.w;
      return { x: p.x - w / 2, y: p.y - h / 2, w, h };
    });
  };

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    const steps: Record<string, () => void> = {
      ArrowLeft: () => {
        pan(-0.1, 0);
      },
      ArrowRight: () => {
        pan(0.1, 0);
      },
      ArrowUp: () => {
        pan(0, -0.1);
      },
      ArrowDown: () => {
        pan(0, 0.1);
      },
      "+": () => {
        setView((v) => zoomed(v, 1 / 1.3, { x: v.x + v.w / 2, y: v.y + v.h / 2 }));
      },
      "=": () => {
        setView((v) => zoomed(v, 1 / 1.3, { x: v.x + v.w / 2, y: v.y + v.h / 2 }));
      },
      "-": () => {
        setView((v) => zoomed(v, 1.3, { x: v.x + v.w / 2, y: v.y + v.h / 2 }));
      },
    };
    const step = e.target === e.currentTarget ? steps[e.key] : undefined;
    if (step) {
      e.preventDefault();
      step();
    }
  };

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    drag.current = { x: e.clientX, y: e.clientY, view, moved: false };
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d || e.buttons === 0) {
      return;
    }
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) {
      return;
    }
    d.moved = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    setView({ ...d.view, x: d.view.x - dx * kpp, y: d.view.y - dy * kpp });
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  return (
    <div className="relative h-full w-full">
      <svg
        ref={svgRef}
        role="group"
        aria-label="Map of Great Britain with each Premier League club at its stadium. Arrow keys pan, plus and minus zoom."
        tabIndex={0}
        className="h-full w-full cursor-grab touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-amber-300 active:cursor-grabbing"
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        preserveAspectRatio="xMidYMid meet"
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
      >
        <defs>
          <pattern id="sea" width="12.12" height="21" patternUnits="userSpaceOnUse">
            <path
              d="M6.06 0 L12.12 3.5 L12.12 10.5 L6.06 14 L0 10.5 L0 3.5 Z"
              fill="none"
              stroke="#12324d"
              strokeWidth="0.8"
            />
          </pattern>
        </defs>
        <rect x={-EXTENT.x} y={-EXTENT.y} width={EXTENT.x * 3} height={EXTENT.y * 3} fill={SEA} />
        <rect
          x={-EXTENT.x}
          y={-EXTENT.y}
          width={EXTENT.x * 3}
          height={EXTENT.y * 3}
          fill="url(#sea)"
        />
        <HexLayer hexes={hexes} fills={fills} opacity={lens.id === "territory" ? 0.55 : 0.8} />
        {[...borders].map(([owner, d]) => {
          const club = placed[owner]?.club;
          const selected = club?.team_id === selectedId;
          return (
            <path
              key={owner}
              d={d}
              fill="none"
              stroke={selected ? GOLD : club ? colourOf(club) : NO_DATA}
              strokeWidth={selected ? 3.5 : 2}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
        {REGIONS.filter((r) => r.home && r.name !== "Isle of Man").map((r) => {
          const p = regionAnchor(r);
          return p ? (
            <text
              key={r.name}
              x={p.x}
              y={p.y}
              textAnchor="middle"
              fontSize={16}
              letterSpacing={6}
              fill="#f5ecd2"
              fillOpacity={0.35}
              className="pointer-events-none font-display uppercase"
            >
              {r.name}
            </text>
          ) : null;
        })}
        {/* Leader lines and stadium markers first, so no marker covers another club's banner. */}
        {banners.map((b, i) => {
          const y = ys[i] ?? b.y;
          const ky = view.y + (y - offset.y) * kpp;
          return (
            <g key={b.club.team_id}>
              {Math.abs(y - b.y) > 1 ? (
                <line
                  x1={b.at.x}
                  y1={b.at.y}
                  x2={b.at.x}
                  y2={ky}
                  stroke={GOLD}
                  strokeOpacity={0.6}
                  vectorEffect="non-scaling-stroke"
                />
              ) : null}
              <polygon
                points={hexPoints(b.at, 6 * kpp)}
                fill={b.club.color ?? NO_DATA}
                stroke={GOLD}
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
              />
            </g>
          );
        })}
        {banners.map((b, i) => {
          const y = ys[i] ?? b.y;
          const km = { x: b.at.x, y: view.y + (y - offset.y) * kpp };
          const selected = b.club.team_id === selectedId;
          const select = () => {
            onSelect(b.club.team_id);
          };
          return (
            <g key={b.club.team_id}>
              <g
                role="button"
                tabIndex={0}
                aria-pressed={selected}
                aria-label={`${b.club.name}, ${lens.label}: ${b.badge}. Open club view.`}
                transform={`translate(${km.x} ${km.y}) scale(${kpp})`}
                className="cursor-pointer focus:outline-none [&:focus-visible>rect:first-child]:stroke-amber-300"
                onClick={select}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    select();
                  }
                }}
              >
                <rect
                  x={-b.width / 2}
                  y={-BANNER_H / 2}
                  width={b.width}
                  height={BANNER_H}
                  rx={4}
                  fill="#0f1b2d"
                  fillOpacity={0.92}
                  stroke={selected ? GOLD : "#c9a22799"}
                  strokeWidth={selected ? 2 : 1}
                />
                <rect
                  x={-b.width / 2 + 2}
                  y={-BANNER_H / 2 + 2}
                  width={b.badge.length * CHAR_W + 8}
                  height={BANNER_H - 4}
                  rx={3}
                  fill={colourOf(b.club)}
                />
                <text
                  x={-b.width / 2 + 6 + (b.badge.length * CHAR_W) / 2}
                  y={4}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={700}
                  fill="#ffffff"
                  stroke="#000000"
                  strokeWidth={2.5}
                  paintOrder="stroke"
                >
                  {b.badge}
                </text>
                <text
                  x={-b.width / 2 + b.badge.length * CHAR_W + 16}
                  y={4}
                  fontSize={12}
                  letterSpacing={1}
                  fill="#f5ecd2"
                  className="font-display uppercase"
                >
                  {b.name}
                </text>
              </g>
            </g>
          );
        })}
      </svg>
      <div className="absolute top-3 left-3 flex flex-col gap-1" aria-label="Map view">
        {[
          {
            label: "Zoom in",
            text: "+",
            act: () => {
              setView((v) => zoomed(v, 1 / 1.3, { x: v.x + v.w / 2, y: v.y + v.h / 2 }));
            },
          },
          {
            label: "Zoom out",
            text: "−",
            act: () => {
              setView((v) => zoomed(v, 1.3, { x: v.x + v.w / 2, y: v.y + v.h / 2 }));
            },
          },
          {
            label: "Reset view",
            text: "⌂",
            act: () => {
              setView(HOME_VIEW);
            },
          },
          {
            label: "Zoom to London",
            text: "LDN",
            act: () => {
              centreOn(LONDON, 70);
            },
          },
        ].map((b) => (
          <button
            key={b.label}
            type="button"
            aria-label={b.label}
            title={b.label}
            onClick={b.act}
            className="h-8 min-w-8 rounded border border-amber-600/60 bg-[#0f1b2d]/90 px-2 text-sm font-semibold text-amber-100 hover:bg-[#1b2d47] focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            {b.text}
          </button>
        ))}
      </div>
    </div>
  );
}
