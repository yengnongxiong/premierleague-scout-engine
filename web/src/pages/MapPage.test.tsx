import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { leagueMap } from "../test/data.synthetic";
import { apiPath, errorBody } from "../test/handlers.synthetic";
import { renderWithProviders } from "../test/render";
import { server } from "../test/server";
import { MapPage } from "./MapPage";

describe("MapPage", () => {
  it("places clubs with a stadium on the map and totals the league", async () => {
    renderWithProviders(<MapPage />);
    expect(await screen.findByText(/Premier League/)).toBeInTheDocument();
    expect(screen.getByText("3 clubs")).toBeInTheDocument();
    expect(screen.getByText("€1.25bn")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Synthetic Rovers, Territory: #1/ })).toBeVisible();
    expect(screen.getByRole("button", { name: /Fixture Town, Territory: –/ })).toBeVisible();
    // No stadium: no banner, and the page says why instead of guessing a location.
    expect(screen.queryByRole("button", { name: /Mock City/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Stadium location not available for Mock City/)).toBeInTheDocument();
  });

  it("opens the club view with receipts and links into the engine", async () => {
    const user = userEvent.setup();
    renderWithProviders(<MapPage />);
    await user.click(await screen.findByRole("button", { name: /Synthetic Rovers/ }));
    const panel = screen.getByRole("complementary", { name: "Synthetic Rovers club view" });
    expect(within(panel).getByText("Rovers Park · 50,000 seats")).toBeInTheDocument();
    expect(within(panel).getByText("45,000")).toBeInTheDocument();
    expect(within(panel).getByText(/90% full/)).toBeInTheDocument();
    expect(within(panel).getByText("18 of 20 players used this season valued")).toBeInTheDocument();
    expect(within(panel).getByText("Striker")).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: /Players who fix it/ })).toHaveAttribute(
      "href",
      "/clubs/1/needs/1-ST",
    );
    expect(within(panel).getByText(/Wikidata · as of 28 Sept? 2026/)).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/?club=1");
    await user.click(within(panel).getByRole("button", { name: "Close club view" }));
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  it("shows Not available for a club without facts and switches lenses via the URL", async () => {
    const user = userEvent.setup();
    renderWithProviders(<MapPage />, { route: "/?club=2" });
    const panel = await screen.findByRole("complementary", { name: "Fixture Town club view" });
    expect(within(panel).getAllByText("Not available").length).toBeGreaterThanOrEqual(3);
    await user.click(screen.getByRole("button", { name: "Attack" }));
    expect(screen.getByRole("button", { name: "Attack" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Synthetic Rovers, Attack: 2\.1\./ })).toBeVisible();
    expect(screen.getByTestId("location")).toHaveTextContent("lens=attack");
  });

  it("shows a loading state", async () => {
    server.use(
      http.get(apiPath("/teams/map"), async () => {
        await delay("infinite");
        return HttpResponse.json(leagueMap);
      }),
    );
    renderWithProviders(<MapPage />);
    expect(await screen.findByText("Surveying the land…")).toBeInTheDocument();
  });

  it("shows an empty state before the first build", async () => {
    server.use(
      http.get(apiPath("/teams/map"), () =>
        HttpResponse.json({ current_season: "2026-27", clubs: [] }),
      ),
    );
    renderWithProviders(<MapPage />);
    expect(await screen.findByText("No clubs yet")).toBeInTheDocument();
  });

  it("shows the API error", async () => {
    server.use(
      http.get(apiPath("/teams/map"), () =>
        HttpResponse.json(errorBody("internal", "Run scout build first."), { status: 500 }),
      ),
    );
    renderWithProviders(<MapPage />);
    expect(await screen.findByText(/Run scout build first/)).toBeInTheDocument();
  });
});
