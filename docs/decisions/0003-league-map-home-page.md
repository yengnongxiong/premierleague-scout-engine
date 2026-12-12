# ADR-0003: A Civilization-style league map as the home page

- Status: Accepted
- Date: 2026-12-12
- Decider: owner (chat request), built by the agent

## Context
The owner asked for a friendlier way into the dashboard, inspired by Andrej Karpathy's
"usaciv" (a Civilization-style map of the US built from public data): show the UK, put each
Premier League club at its home stadium, and let a click open that club.

The engine already had everything about a club except where it plays. None of the match
sources carry coordinates; ESPN's scoreboards (already downloaded for possession) carry each
club's colour and every match's attendance, unused so far.

## Decision
- **Home page.** `/` is a hex map of Great Britain (Natural Earth 1:50m outlines, public
  domain, a 31 kB file in `web/src/assets/`). Each land hex within 70 km of a stadium belongs
  to the nearest club, coloured in its ESPN colour, with Civ-style borders. The club
  diagnosis moves to `/clubs`; every other route is unchanged.
- **Lenses** recolour territories by one real metric each (league points, attack, defence,
  pressing, crowds, squad value, biggest need) on a colour-blind-safe ramp. The value is
  printed on every club banner, so colour is never the only signal.
- **Club view** (side panel): table position, average home crowd and % of capacity, summed
  Transfermarkt estimated market value of the players used this season (with coverage and a
  stale badge), top need with links to its shortlist and the full diagnosis, team KPIs with
  league percentiles, and receipts.
- **New data, all free:** stadium coordinates and capacity from **Wikidata** (one SPARQL
  request, CC0), with a committed `data/overrides/venue_overrides.csv` for clubs Wikidata
  hasn't updated (Brentford); attendance and club colours parsed from the **ESPN**
  scoreboards already on disk (no new requests). Migrations 0007-0008.
- **One endpoint**, `GET /teams/map`, returns everything for all clubs in one cached call
  (about 1.6 s uncached on live data, then served from the LRU cache).
- **No external calls from the page.** No map tiles, web fonts or logos are fetched; the
  serif is a system font stack.

## Alternatives considered
- **A tile map library (Leaflet/MapLibre):** realistic, but needs a tile server (external
  calls at view time) and adds a dependency for what is a stylised, 20-point map. Rejected.
- **Hard-coding stadium coordinates in config:** simplest, but they would be numbers without
  a receipt (CLAUDE.md rule 1). Rejected in favour of Wikidata plus sourced overrides.
- **ClubElo for a "strength" lens:** `api.clubelo.com` timed out from the owner's network
  (noted once, not retried). The league table and xG lenses cover strength.

## Consequences
- The map opens with England and Wales in view; London's six clubs sit within 25 km, so
  their banners are spread apart with leader lines, and a "London" button zooms in.
- Territories are a presentation device (nearest stadium), not a claim about fan bases.
- Wikidata can lag stadium moves; the override file is the fix, and a missing stadium shows
  "Stadium location not available" instead of a guessed position.
