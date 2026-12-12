import { useCallback } from "react";
import { Link } from "react-router";

import { ClubPanel } from "../components/ClubPanel";
import { ClubPicker } from "../components/ClubPicker";
import { HexMap } from "../components/HexMap";
import { EmptyState, LoadingState, QueryError } from "../components/states";
import { useLeagueMap } from "../hooks/teams";
import { formatDate, formatEurCompact, formatInteger } from "../lib/format";
import { LENSES, RAMP_STOPS, lensById } from "../lib/lenses";
import type { Club, Lens } from "../lib/lenses";
import { parseIntParam, useQueryParams } from "../lib/urlState";

function newest(values: (string | null | undefined)[]): string | null {
  return values.reduce<string | null>((a, v) => (v && (!a || v > a) ? v : a), null);
}

/** League "yields" for the top bar, each summed only over clubs that have the fact. */
function Yields({ clubs, season }: { clubs: Club[]; season: string }) {
  const goals = clubs.reduce((n, c) => n + (c.table?.goals_for ?? 0), 0);
  const crowds = clubs.flatMap((c) => (c.crowd ? [c.crowd] : []));
  const crowdMatches = crowds.reduce((n, c) => n + c.matches, 0);
  const avgCrowd = crowdMatches
    ? crowds.reduce((n, c) => n + c.average * c.matches, 0) / crowdMatches
    : null;
  const values = clubs.flatMap((c) => (c.squad_value ? [c.squad_value.total_eur] : []));
  const asOf = newest(clubs.map((c) => c.table?.as_of));
  const items = [
    { icon: "⚽", label: "Goals", value: clubs.some((c) => c.table) ? formatInteger(goals) : "–" },
    {
      icon: "👥",
      label: "Average crowd",
      value: avgCrowd === null ? "–" : formatInteger(avgCrowd),
    },
    {
      icon: "🪙",
      label: "Squad value (Transfermarkt estimated)",
      value: values.length ? formatEurCompact(values.reduce((a, b) => a + b, 0)) : "–",
    },
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-amber-700/50 bg-[#0f1b2d] px-4 py-2 text-amber-50">
      <h1 className="font-display text-lg tracking-[0.2em] uppercase">
        <span aria-hidden="true" className="text-amber-300">
          ★{" "}
        </span>
        Premier League <span className="text-amber-200/80">{season}</span>
      </h1>
      <ul className="flex flex-wrap gap-x-4 text-sm" aria-label="League totals">
        <li>{clubs.length} clubs</li>
        {items.map((i) => (
          <li key={i.label} title={i.label}>
            <span aria-hidden="true">{i.icon} </span>
            <span className="sr-only">{i.label}: </span>
            {i.value}
          </li>
        ))}
      </ul>
      {asOf ? (
        <p className="ml-auto text-xs text-amber-100/70">Results as of {formatDate(asOf)}</p>
      ) : null}
    </div>
  );
}

function LensBar({
  lens,
  onChange,
  panelOpen,
}: {
  lens: Lens;
  onChange: (id: string) => void;
  panelOpen: boolean;
}) {
  // With the club view open (max-w-sm = 24rem on the right), centre the bar in what's left.
  const place = panelOpen
    ? "left-[calc((100%-24rem)/2)] w-[min(56rem,calc(100%-25.5rem))]"
    : "left-1/2 w-[min(56rem,calc(100%-1.5rem))]";
  return (
    <div
      className={`absolute bottom-3 ${place} z-[5] -translate-x-1/2 rounded border border-amber-700/60 bg-[#0f1b2d]/95 p-2 text-amber-50 shadow-xl`}
    >
      <div role="group" aria-label="Map lens" className="flex flex-wrap justify-center gap-1">
        {LENSES.map((l) => (
          <button
            key={l.id}
            type="button"
            aria-pressed={l.id === lens.id}
            onClick={() => {
              onChange(l.id);
            }}
            className={
              l.id === lens.id
                ? "rounded border border-amber-400 bg-amber-500/25 px-2.5 py-1 text-sm font-semibold"
                : "rounded border border-transparent px-2.5 py-1 text-sm text-amber-100/85 hover:border-amber-700"
            }
          >
            {l.label}
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-3 text-xs text-amber-100/80">
        {lens.id === "territory" ? null : (
          <span className="flex items-center gap-1.5" aria-hidden="true">
            {lens.lowLabel}
            <span
              className="inline-block h-2.5 w-28 rounded-sm"
              style={{ background: `linear-gradient(90deg, ${RAMP_STOPS.join(", ")})` }}
            />
            {lens.highLabel}
            <span className="ml-1 inline-block h-2.5 w-3 rounded-sm bg-gray-500" /> Not available
          </span>
        )}
        <span>{lens.description}</span>
      </div>
    </div>
  );
}

/** Home page: a Civilization-style map of the league (ADR-0003). */
export function MapPage() {
  const [params, update] = useQueryParams();
  const lens = lensById(params.get("lens"));
  const selectedId = parseIntParam(params.get("club")) ?? null;
  const map = useLeagueMap();
  const close = useCallback(() => {
    update({ club: undefined });
  }, [update]);

  if (map.isPending) {
    return <LoadingState label="Surveying the land…" />;
  }
  if (map.isError) {
    return (
      <div className="mx-auto max-w-6xl p-6">
        <QueryError error={map.error} onRetry={() => void map.refetch()} />
      </div>
    );
  }
  const { clubs, current_season: season } = map.data;
  if (clubs.length === 0) {
    return (
      <div className="mx-auto max-w-6xl p-6">
        <EmptyState title="No clubs yet">
          Run <code>uv run scout demo</code> to download and build this season&apos;s data.
        </EmptyState>
      </div>
    );
  }
  const unplaced = clubs.filter((c) => !c.venue);
  const selected = clubs.find((c) => c.team_id === selectedId) ?? null;

  return (
    <div className="flex h-[calc(100vh-3.5rem)] min-h-[32rem] flex-col bg-[#0b2236]">
      <Yields clubs={clubs} season={season} />
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <HexMap
          clubs={clubs}
          lens={lens}
          selectedId={selectedId}
          onSelect={(id) => {
            update({ club: id });
          }}
        />
        <div className="absolute top-3 right-3 w-72 rounded bg-white/95 p-2 shadow">
          <ClubPicker
            label="Find a club"
            onSelect={(hit) => {
              update({ club: hit.team_id });
            }}
          />
        </div>
        {unplaced.length > 0 ? (
          <p className="absolute top-24 right-3 w-72 rounded bg-amber-50 p-2 text-xs text-amber-950 shadow">
            Stadium location not available for {unplaced.map((c) => c.name).join(", ")}. Run{" "}
            <code>uv run scout ingest --source wikidata</code>, or open them from{" "}
            <Link className="underline" to="/clubs">
              Club diagnosis
            </Link>
            .
          </p>
        ) : null}
        <LensBar
          lens={lens}
          panelOpen={selected !== null}
          onChange={(id) => {
            update({ lens: id === "territory" ? undefined : id });
          }}
        />
        {selected ? <ClubPanel club={selected} onClose={close} /> : null}
      </div>
    </div>
  );
}
