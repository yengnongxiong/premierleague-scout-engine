import { useEffect } from "react";
import { Link } from "react-router";

import {
  NOT_AVAILABLE,
  formatEurCompact,
  formatInteger,
  formatOrdinal,
  formatPer90,
  formatScore,
  formatShare,
} from "../lib/format";
import { positionLabel } from "../lib/labels";
import type { Club } from "../lib/lenses";
import { StaleBadge } from "./Badges";
import { PercentileBar } from "./PercentileBar";
import { Receipt } from "./Receipt";
import type { ReceiptItem } from "./Receipt";

function Stat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded border border-amber-900/15 bg-white/70 p-2">
      <p className="text-xs tracking-wide text-slate-600 uppercase">{label}</p>
      <p className="text-lg font-semibold text-slate-900">{value}</p>
      {detail ? <p className="text-xs text-slate-600">{detail}</p> : null}
    </div>
  );
}

/** The map's "City View": one club's key facts with receipts and links into the engine. */
export function ClubPanel({ club, onClose }: { club: Club; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const { venue, table, crowd, squad_value: value, top_need: need } = club;
  const receipts: ReceiptItem[] = [
    ...(venue ? [{ source: venue.source, asOf: venue.as_of }] : []),
    ...(table ? [{ source: table.source, asOf: table.as_of }] : []),
    ...(crowd ? [{ source: crowd.source, asOf: crowd.as_of }] : []),
    ...club.kpis.map((k) => ({ source: k.source, asOf: k.as_of })),
    ...(value ? value.sources.map((s) => ({ source: s, asOf: value.oldest_tm_date })) : []),
  ];
  const fill = crowd && venue?.capacity ? crowd.average / venue.capacity : null;

  return (
    <aside
      aria-label={`${club.name} club view`}
      className="absolute inset-y-0 right-0 z-10 flex w-full max-w-sm flex-col overflow-y-auto border-l-2 border-amber-600/70 bg-[#f6f1e3] shadow-2xl"
    >
      <header className="flex items-start gap-3 bg-[#0f1b2d] p-4 text-amber-50">
        <span
          className="flex h-12 w-12 shrink-0 items-center justify-center text-lg font-bold text-white [clip-path:polygon(50%_0,100%_25%,100%_75%,50%_100%,0_75%,0_25%)]"
          style={{ backgroundColor: club.color ?? "#6b7280" }}
          aria-label={table ? `League position ${table.position}` : "League position not available"}
        >
          <span className="[text-shadow:0_0_3px_#000]">{table ? table.position : "–"}</span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs tracking-widest text-amber-300/80 uppercase">Club view</p>
          <h2 className="font-display text-2xl tracking-wide uppercase">{club.name}</h2>
          <p className="text-sm text-amber-100/80">
            {venue
              ? `${venue.stadium}${venue.capacity ? ` · ${formatInteger(venue.capacity)} seats` : ""}`
              : `Stadium ${NOT_AVAILABLE.toLowerCase()}`}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close club view"
          className="rounded px-2 text-xl leading-none text-amber-100 hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-amber-300"
        >
          ×
        </button>
      </header>

      <div className="flex flex-col gap-4 p-4">
        <div className="grid grid-cols-2 gap-2">
          <Stat
            label="League"
            value={table ? `${formatOrdinal(table.position)} · ${table.points} pts` : NOT_AVAILABLE}
            detail={
              table
                ? `${table.played} played · GD ${table.goal_difference > 0 ? "+" : ""}${table.goal_difference}`
                : undefined
            }
          />
          <Stat
            label="Home crowd"
            value={crowd ? formatInteger(crowd.average) : NOT_AVAILABLE}
            detail={
              crowd
                ? `${crowd.matches} home matches${fill !== null ? ` · ${formatShare(fill)} full` : ""}`
                : undefined
            }
          />
          <div className="col-span-2">
            <Stat
              label="Squad value (Transfermarkt estimated market value)"
              value={value ? formatEurCompact(value.total_eur) : NOT_AVAILABLE}
              detail={
                value
                  ? `${value.players_valued} of ${value.players} players used this season valued`
                  : undefined
              }
            />
            {value && value.stale_players > 0 ? (
              <p className="mt-1 flex items-center gap-2 text-xs text-slate-700">
                <StaleBadge /> {value.stale_players} values come from the June 2026 snapshot.
              </p>
            ) : null}
          </div>
        </div>

        <section
          aria-labelledby="need-heading"
          className="rounded border border-amber-900/20 bg-white/70 p-3"
        >
          <h3 id="need-heading" className="text-xs tracking-wide text-slate-600 uppercase">
            Biggest need
          </h3>
          {need ? (
            <>
              <p className="text-lg font-semibold text-slate-900">
                {positionLabel(need.position_group)}
              </p>
              <p className="text-sm text-slate-700">Need severity {formatScore(need.severity)}</p>
              <Link
                to={`/clubs/${club.team_id}/needs/${need.need_id}`}
                className="mt-2 inline-block rounded bg-accent-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-800"
              >
                Players who fix it →
              </Link>
            </>
          ) : (
            <p className="text-sm text-slate-700">{NOT_AVAILABLE}</p>
          )}
          <Link
            to={`/clubs?team=${club.team_id}`}
            className="mt-2 block text-sm font-medium text-accent-800 underline underline-offset-2"
          >
            Full squad diagnosis
          </Link>
        </section>

        <section aria-labelledby="kpi-heading">
          <h3 id="kpi-heading" className="text-xs tracking-wide text-slate-600 uppercase">
            Team metrics vs the league
          </h3>
          {club.kpis.length === 0 ? (
            <p className="text-sm text-slate-700">{NOT_AVAILABLE}</p>
          ) : (
            club.kpis.map((k) => (
              <PercentileBar
                key={k.kpi}
                label={`${k.label}: ${formatPer90(k.value)}`}
                percentile={k.percentile}
                detail={`${k.matches} matches · ${k.n_peers} clubs`}
              />
            ))
          )}
        </section>

        <Receipt items={receipts} />
      </div>
    </aside>
  );
}
