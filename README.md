<div align="center">

# ⚽ PL Scout Engine

**Moneyball for the Premier League.**<br>
Pick a club on a map of Britain, see where its squad is weakest, and get the players who fix it,<br>
with the evidence behind every number.

[![CI](https://github.com/yengnongxiong/premierleague-scout-engine/actions/workflows/ci.yml/badge.svg)](https://github.com/yengnongxiong/premierleague-scout-engine/actions/workflows/ci.yml)
![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/API-FastAPI-009688?logo=fastapi&logoColor=white)
![React + TypeScript](https://img.shields.io/badge/UI-React%20%2B%20TypeScript-3178C6?logo=typescript&logoColor=white)
![SQL](https://img.shields.io/badge/Data-SQLite%20%7C%20Postgres-336791?logo=postgresql&logoColor=white)
![Built with Claude Code](https://img.shields.io/badge/Built%20with-Claude%20Code-D97757?logo=anthropic&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

[What it does](#what-it-does) · [Built with](#built-with) · [Tour](#tour) · [Try it](#try-it-yourself) · [How it works](#how-it-works) · [Results](#results) · [Docs](#project-documents)

</div>

![The league map: every Premier League club at its stadium, its colour claiming the land around it, Civilization-style](docs/screenshots/map.png)

## What it does

Clubs don't recruit by asking *"who is the best player?"* They ask **"where is our squad weak, and who fixes it?"** PL Scout Engine answers that with data, the way the Oakland A's did in *Moneyball*.

| | Step | What happens |
|:-:|---|---|
| 🗺️ | **Explore** | Open the league map. Every club sits at its real stadium and claims the land around it in its colours. Switch *lenses* to recolour Britain by attack, defence, pressing, crowds, squad value or biggest need. |
| 🔍 | **Diagnose** | Click a club. The engine compares each position group with a benchmark (by default, last season's top six) and ranks where the squad falls short, e.g. *"strikers: chance quality in the 15th percentile, benchmark 57th"*. |
| 🎯 | **Recommend** | For each need it ranks Premier League players who would fix it, with a 0–100 **FitScore** you can open up, next to their market value. |
| 📝 | **Explain** | It writes a plain-English **scouting report** for any player and checks that every number in it really exists in the data. |

It runs on **free public data**, on your own computer, with **no paid AI**.

> **No number without a receipt.** Every number shows where it came from and when (*"Understat · as of 12 Dec 2026"*). Missing data says *"Not available"*, never a silent zero. Stand-in metrics carry a *proxy* badge, old market values a *stale* badge. The models are tested on a season they never saw, with results in [`docs/EVALUATION.md`](docs/EVALUATION.md).

## Built with

You don't need to know any of these to use the app. Here is what each piece is, in plain words, and the job it does in this project.

### 🤖 The builder: Claude Code

**[Claude Code](https://www.anthropic.com/claude-code)** is Anthropic's AI coding agent. It works in a terminal like a software engineer: it reads the code, writes changes, runs the tests and commits with git.

- **Why it matters:** the whole project, about 16,000 lines of Python and a 7,000-line React app, was written by Claude Code in time-boxed sessions. It worked from a product spec written by the owner ([`PRD.md`](PRD.md)) and a working agreement ([`CLAUDE.md`](CLAUDE.md)).
- **How it was used:** the working agreement sets the rules. Code reaches `main` only after tests, lint and type checks pass. Tests are never weakened. No number is invented. Every decision is written down in [`docs/PROGRESS.md`](docs/PROGRESS.md) and, for big ones, in a decision record ([`docs/decisions/`](docs/decisions/)).
- **What the human did:** decided *what* to build and *why* (personas, user stories, success metrics, milestones), reviewed the results, and ran it on real data.

### 🧱 The stack at a glance

<table>
<tr><th>Layer</th><th>Tool</th><th>In plain words</th><th>Its job here</th></tr>

<tr><td rowspan="3"><b>Languages</b></td>
<td>🐍 Python 3.12</td><td>A popular language for data work</td><td>Everything behind the scenes: downloading, cleaning, maths, machine learning, the API</td></tr>
<tr><td>🟦 TypeScript</td><td>JavaScript with type checking</td><td>The dashboard you click around in</td></tr>
<tr><td>🗄️ SQL</td><td>The language of databases</td><td>League tables, per-90 totals and percentiles, computed inside the database (<a href="src/scout/db/sql/"><code>db/sql/</code></a>)</td></tr>

<tr><td rowspan="6"><b>Data pipeline</b></td>
<td>httpx + tenacity</td><td>A web client that retries politely</td><td>Downloads every source with rate limits, caching and a clear User-Agent</td></tr>
<tr><td>soccerdata</td><td>A football-data scraping library</td><td>Reads Understat's expected-goals data</td></tr>
<tr><td>pydantic + pandera</td><td>Data validators</td><td>Stop the build if a source changes shape, instead of silently storing zeros</td></tr>
<tr><td>pandas + NumPy</td><td>Spreadsheet-style tables in code</td><td>Per-90 rates, season blending, shrinkage toward the average</td></tr>
<tr><td>rapidfuzz + unidecode</td><td>Fuzzy text matching</td><td>Recognise "Bruno Borges Fernandes" and "Bruno Fernandes" as one player</td></tr>
<tr><td>SQLAlchemy + Alembic</td><td>A database toolkit and its version control</td><td>The warehouse tables and their upgrades, on SQLite by default or Postgres</td></tr>

<tr><td rowspan="3"><b>Analysis</b></td>
<td>scikit-learn</td><td>The standard machine-learning library</td><td>Playing-style groups (Gaussian mixtures), similar players, a stats-implied market value with an 80% range</td></tr>
<tr><td>Hand-written algorithms</td><td>Classic computer-science building blocks</td><td>Heap top-k, k-d tree, LRU cache, token bucket, union-find, trie, edit distance (<a href="src/scout/dsa/"><code>dsa/</code></a>)</td></tr>
<tr><td>Jinja2 + fpdf2</td><td>Text templates and a PDF writer</td><td>Scouting reports as text, Markdown or PDF, fact-checked before they're shown</td></tr>

<tr><td rowspan="2"><b>Serving</b></td>
<td>FastAPI + uvicorn</td><td>A fast Python web-API framework</td><td>Read-only endpoints the dashboard calls, with auto-generated docs at <code>/docs</code></td></tr>
<tr><td>Typer</td><td>A command-line toolkit</td><td>The <code>scout</code> command: <code>ingest</code>, <code>build</code>, <code>train</code>, <code>demo</code> and more</td></tr>

<tr><td rowspan="5"><b>Dashboard</b></td>
<td>⚛️ React 19 + Vite</td><td>A UI library and its fast build tool</td><td>The pages: league map, diagnosis, shortlist, player, compare, backtest, methodology</td></tr>
<tr><td>Tailwind CSS</td><td>Styling with small utility classes</td><td>The look, including the map's navy-and-gold theme</td></tr>
<tr><td>TanStack Query + Table</td><td>Data-fetching and table helpers</td><td>Loading, caching and sortable tables</td></tr>
<tr><td>Recharts + hand-drawn SVG</td><td>Charts, plus plain vector graphics</td><td>The Moneyball chart and age curves; the hex map is drawn by hand from <a href="https://www.naturalearthdata.com/">Natural Earth</a> outlines</td></tr>
<tr><td>openapi-typescript</td><td>Turns an API description into types</td><td>The dashboard's API client is generated, so front and back end can't drift apart</td></tr>

<tr><td rowspan="5"><b>Quality</b></td>
<td>uv + npm</td><td>Package managers</td><td>Install exact, locked versions with one command</td></tr>
<tr><td>pytest + Vitest</td><td>Test runners</td><td>500+ Python and 72 web tests, all offline on made-up data</td></tr>
<tr><td>Testing Library + MSW</td><td>Test helpers that click like a user and fake the API</td><td>Every page tested while loading, empty, failing and working</td></tr>
<tr><td>ruff, mypy, ESLint, Prettier</td><td>Linters, type checkers and formatters</td><td>Catch mistakes and keep one style</td></tr>
<tr><td>GitHub Actions</td><td>Cloud checks on every push</td><td>Runs everything above, on SQLite and Postgres, plus an API-contract check</td></tr>
</table>

### 📡 Free data sources

| Source | What it gives | How it's fetched |
|---|---|---|
| [Fantasy Premier League API](https://fantasy.premierleague.com/api/bootstrap-static/) | Minutes, goals, xG, defensive actions, availability, fixtures, results | One request per gameweek (about 30 s for a whole season) |
| [Understat](https://understat.com) | Expected goals and assists, shots, team pressing (PPDA) | Through `soccerdata` |
| [ESPN](https://www.espn.com/soccer/) | Possession, home attendance, club colours | Public scoreboard JSON; a refresh asks only for new or unfinished match days |
| [Wikidata](https://www.wikidata.org) | Stadium locations and capacities | One SPARQL query |
| [Transfermarkt](https://www.transfermarkt.com) | Estimated market values with their as-of dates | Public [`transfermarkt-datasets`](https://github.com/dcaribou/transfermarkt-datasets) snapshot; optional self-hosted live API |
| [vaastav archive](https://github.com/vaastav/Fantasy-Premier-League) | Past FPL seasons | CSV files from GitHub |
| [Natural Earth](https://www.naturalearthdata.com/) | Map outlines of Britain and Ireland | A 31 kB file in the repo (public domain) |

## Tour

*Screenshots from a local run on live 2026-27 data.*

**1. The league map.** Clubs sit at their real stadiums. Click a banner to open the **club view**: league position, home crowd, squad value, biggest need, team metrics, and links into the engine.

![Club view for Man Utd on the league map](docs/screenshots/map-club.png)

**2. Lenses.** Recolour Britain by one metric. The value is also printed on each banner, so colour is never the only signal.

![The squad value lens: territories shaded by summed Transfermarkt estimated market value](docs/screenshots/map-lens.png)

**3. Ranked candidates for a need.** Open any player's FitScore to see exactly why they rank where they do.

![Shortlist of candidates with a FitScore breakdown](docs/screenshots/shortlist.png)

**4. A player page and an auto-written scouting report**, fact-checked and ready to copy or download as a PDF.

![Player page](docs/screenshots/player.png)

<details>
<summary><b>More screens:</b> diagnosis, Moneyball, report, compare, backtest, methodology</summary>

| Club diagnosis | Moneyball view |
|---|---|
| ![Diagnosis page](docs/screenshots/diagnosis.png) | ![Market value against stats-implied value](docs/screenshots/moneyball.png) |
| **Compare a candidate with the current starter** | **Backtest: did past needs match real signings?** |
| ![Compare page](docs/screenshots/compare.png) | ![Backtest page](docs/screenshots/backtest.png) |

<img src="docs/screenshots/report.png" alt="Scouting report" width="560">

![Methodology and data page](docs/screenshots/methodology.png)

</details>

## Try it yourself

You need [uv](https://docs.astral.sh/uv/) (it installs Python 3.12 for you), [Node.js](https://nodejs.org/) 22 or newer, and an internet connection for the first download.

```bash
git clone https://github.com/yengnongxiong/premierleague-scout-engine.git
cd premierleague-scout-engine
uv sync --all-extras
uv run scout demo
```

Then open **http://localhost:5173**. That one command downloads the data politely, checks it, builds the database, trains the models and starts the dashboard. Later runs start in seconds with `uv run scout demo --skip-build`; add `--refresh` to fetch new match data.

<details>
<summary><b>Optional extras</b>: current market values, Postgres, a local AI writer</summary>

- **Current Transfermarkt values:** run the free, self-hosted [`felipeall/transfermarkt-api`](https://github.com/felipeall/transfermarkt-api) on port 8001. Without it, values come from a public snapshot that ends in June 2026 and are labelled *stale*.
- **Postgres instead of SQLite:** `docker compose up -d db`, then `export SCOUT_DATABASE_URL=postgresql+psycopg://scout:scout@localhost:5432/scout` before `uv run scout demo`. CI checks that both databases give identical answers.
- **Local AI-written reports:** set `REPORT_ENGINE=ollama` and `SCOUT_OLLAMA_MODEL=<model>` with [Ollama](https://ollama.com) running. A rewrite is shown only if every number and name in it passes the fact checker; otherwise you get the template report.

</details>

<details>
<summary><b>Command reference</b></summary>

```bash
uv run scout --help
uv run scout ingest --source all        # or fpl, vaastav, understat, espn, wikidata, transfermarkt, ...
uv run scout build                      # raw → validated → warehouse → features
uv run scout train                      # models + docs/EVALUATION.md
uv run scout doctor                     # freshness, coverage, validation, FPL schema
uv run scout diagnose "Man Utd"         # needs, from the terminal
uv run scout recommend "Man Utd" --need ST --max-value 40
uv run scout report "Erling Haaland" --team "Man Utd" --pdf report.pdf
uv run scout backtest                   # last season's needs vs this season's arrivals
uv run scout api                        # FastAPI on :8000 (docs at /docs)
uv run scout export-openapi             # writes web/openapi.json

make check        # ruff, mypy, pytest with coverage, and the web lint/typecheck/test/build
make contract     # export OpenAPI, regenerate the TypeScript types, fail on drift
```

</details>

## How it works

```mermaid
flowchart LR
  A["1. Collect<br/>FPL · Understat · ESPN<br/>Wikidata · Transfermarkt"] --> B["2. Check & connect<br/>pydantic · pandera<br/>fuzzy name matching"]
  B --> C["3. Store<br/>SQL warehouse<br/>every number has a receipt"]
  C --> D["4. Analyse<br/>needs · FitScore<br/>machine learning"]
  D --> E["5. Show<br/>FastAPI → React<br/>map, pages, reports"]
```

1. **Collect.** Each source has one small adapter that downloads politely (rate limits, caching, retries) and saves the raw answer untouched, so every build can be replayed offline.
2. **Check & connect.** Every download is validated; a changed format stops the build instead of storing zeros. Each player is matched across sources by club, name similarity and date of birth.
3. **Store.** Everything lands in a SQL database where each number keeps its source and timestamp.
4. **Analyse.** Rates per 90 minutes, this season blended with last while samples are small, shrunk toward the position average, defensive numbers adjusted for possession, and percentiles among players in the same position. The engine then scores needs and candidates; machine-learning models add playing styles, similar players, a stats-implied value and age curves.
5. **Show.** A read-only API serves the dashboard and reports. The dashboard never calls an outside website: no map tiles, web fonts or logos are fetched.

<details>
<summary><b>The method in a little more detail</b></summary>

- **Rates** are per 90 minutes, **blended** with last season while this season's sample is small: `(m_cur·r_cur + λ·m_prev·r_prev) / (m_cur + λ·m_prev)`, with last season's minutes capped. They are then **shrunk** toward the position average: `(n·rate + k·prior) / (n + k)`.
- **Defensive volume** is **possession-adjusted** (`× 0.5 / opponent possession`, clipped); without possession data it is flagged "unadjusted".
- **Percentiles** rank players within their position group, among those above a minutes threshold, always with the number of peers.
- **Diagnosis:** minutes-weighted group percentiles against the benchmark; severity = Σ KPI weight × shortfall. It also flags weak links, depth, age and contract risks, and team-level needs.
- **FitScore** = 0.40 NeedFill + 0.25 RoleQuality + 0.15 Reliability + 0.10 StyleFit + 0.10 AgeProfile, plus an **upgrade gate** against the current starter.
- **Machine learning:** Gaussian-mixture role archetypes (k chosen by BIC), cosine similarity, a gradient-boosted **stats-implied value** with a conformally calibrated 80% band, and delta-method age curves.
- **The map:** a hex grid over Natural Earth outlines; each land hex within 70 km of a stadium belongs to the nearest club (a Voronoi partition, like Civilization's city borders). See [ADR-0003](docs/decisions/0003-league-map-home-page.md).
- **Reports:** a fact sheet, Jinja2 templates, an optional local LLM rewrite, and a **grounding validator** that rejects any number, date or name not in the fact sheet.

The full method is in [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md) and on the dashboard's Methodology page.

</details>

## Results

| Measure | Result |
|---|---|
| Stats-implied value vs a naive baseline (held-out 2025-26 season) | **28% lower error** (median 27.7% vs 40.7% off) |
| Uncertainty band coverage | **80%**, calibrated (the raw quantile models covered only 49%) |
| Players linked across sources (share of minutes) | Understat **98.1%**, Transfermarkt **80.1%** (the snapshot predates summer signings) |
| FPL download for a season | **34 requests, 33 s** (was ~450 requests, ~7½ min) |
| API response time, all 20 clubs, uncached (p95) | **107 ms** diagnosis, **218 ms** shortlist |
| Backtest: top-3 needs vs positions later signed | 49% (a naive baseline scores 73%; clubs sign for many reasons, so this stays exploratory) |

<details>
<summary><b>What it demonstrates, for engineers</b></summary>

| Skill | Where to look |
|---|---|
| **SQL & data modelling** | Star-schema warehouse, migrations, CTE and window-function queries in [`src/scout/db/sql/`](src/scout/db/sql/), each checked against a pandas twin |
| **APIs** | Consuming several external sources politely; a typed REST API in [`src/scout/api/`](src/scout/api/) with a generated TypeScript client |
| **System design** | Medallion layers (raw → validated → warehouse), adapter pattern, batch build vs read-only request path, caching, rate limiting |
| **Data structures & algorithms** | Heap top-k, k-d tree, LRU cache, token bucket, union-find, trie and Levenshtein distance in [`src/scout/dsa/`](src/scout/dsa/); hex grids, point-in-polygon and Voronoi territories in [`web/src/lib/hexmap.ts`](web/src/lib/hexmap.ts) |
| **Machine learning & statistics** | Time-split evaluation against a baseline, calibrated uncertainty, clustering, similarity search, empirical-Bayes shrinkage |
| **Testing & CI** | 500+ Python and 72 web tests, 94% coverage, network-free tests, Postgres parity tests, an API-contract check |
| **Product management** | [PRD](PRD.md) with personas, prioritised user stories, success metrics and their results, a risk register, and decision records ([ADRs](docs/decisions/)) |

</details>

### Repository map

```text
premierleague-scout-engine/
├── src/scout/   the engine: collect → check → store → analyse → serve   (guide: src/scout/README.md)
├── web/         the React + TypeScript dashboard and league map          (guide: web/README.md)
├── config/      every weight, threshold and mapping, no magic numbers    (guide: config/README.md)
├── tests/       ~500 offline tests on made-up data                       (guide: tests/README.md)
├── docs/        methodology, evaluation, decisions, build log            (guide: docs/README.md)
├── data/        local data, never committed, plus sourced overrides      (guide: data/README.md)
├── scripts/     one-off tools (k-d tree benchmark, CI preflight)
├── PRD.md       the product requirements document
└── CLAUDE.md    the working agreement the AI coding agent follows
```

## Project documents

| Document | What it answers |
|---|---|
| [PRD.md](PRD.md) | What was built and why: problem, users, stories, success metrics and results, milestones, risks |
| [docs/METHODOLOGY.md](docs/METHODOLOGY.md) | How every number is calculated |
| [docs/EVALUATION.md](docs/EVALUATION.md) | How well the models do on live data |
| [docs/decisions/](docs/decisions/) | Why the big choices were made (React over Streamlit, ESPN over FotMob, the league map) |
| [docs/PROGRESS.md](docs/PROGRESS.md) | The build log: every task, decision and session |

## How it was built

This project is also an experiment in **product management with an AI engineer**.

1. **The product owner, Yengnong Xiong, wrote the spec**: a [PRD](PRD.md) with personas, prioritised user stories, a methodology, success metrics and milestones with acceptance criteria, plus a working agreement for the AI, [`CLAUDE.md`](CLAUDE.md).
2. **Claude Code built it** in time-boxed sessions, milestone by milestone (M0 to M9, five stretch goals, then v1.1's map and new data). It logged every task and decision in [`docs/PROGRESS.md`](docs/PROGRESS.md) and recorded larger choices as [ADRs](docs/decisions/).
3. **Guardrails kept it honest**: only passing code reaches `main`, tests are never weakened, there are no fabricated numbers, and CI acts as the contract.
4. **Then reality checked it.** Everything passed on test data, but the first run on live data exposed 20 issues. FPL had switched to full legal names, one source had vanished, and a value band was overconfident. Each was fixed test-first. The lessons are in [PRD §21](PRD.md#21-outcomes-and-lessons-learned).

## Limitations

- Player-level pressing and ball progression use **proxies** (possession-adjusted defensive actions; xGBuildup and xGChain), because pressure and progressive-pass counts need event data that isn't freely available. Proxies are badged wherever they appear.
- Without the optional self-hosted Transfermarkt API, market values come from a **June 2026 snapshot** and are labelled stale.
- The stats-implied value **learns the market's own biases**; it is not a transfer-fee prediction.
- Candidates are **Premier League players only**. Goalkeeper ratings are limited (no free post-shot xG data) and say so.
- Map territories show the land nearest each stadium, not where fans live.

## License, data and disclaimer

- **Code:** [MIT](LICENSE).
- **Data:** downloaded on your machine for personal, non-commercial use, never committed to this repository, and fetched politely (rate limits, caching, a descriptive User-Agent). Map outlines: Natural Earth (public domain). Stadiums: Wikidata (CC0).
- This is an independent portfolio project, not affiliated with the Premier League, Fantasy Premier League, Understat, ESPN, Wikidata or Transfermarkt. Transfermarkt figures are **estimated market values**, not prices or fees.
