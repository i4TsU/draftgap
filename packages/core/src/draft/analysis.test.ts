import { describe, expect, test } from "bun:test";
import { analyzeDraft, analyzeDuoPair } from "./analysis";
import { getDuoPriorGames } from "./role-pair-priors";
import { syntheticDataset } from "./testing/synthetic-dataset";
import { Dataset } from "../models/dataset/Dataset";
import { Role } from "../models/Role";

// Written out here, not imported, so that the expected numbers below do not
// follow a change in the code under test.
const rating = (winrate: number) => 400 * Math.log10(winrate / (1 - winrate));
const winrate = (value: number) => 1 / (1 + 10 ** (-value / 400));

type Stats = { games: number; wins: number };

function setBase(dataset: Dataset, key: string, role: Role, stats: Stats) {
    Object.assign(dataset.championData[key]!.statsByRole[role], stats);
}

describe("analyzeDuoPair", () => {
    // A 55% top laner and a 48% jungler whose two pages hold different
    // games and different win rates for the pair.
    function duo(topPage: Stats, junglePage: Stats) {
        const dataset = syntheticDataset({
            champions: [
                { key: "top", games: { [Role.Top]: 20_000 } },
                { key: "jungle", games: { [Role.Jungle]: 20_000 } },
            ],
        });
        setBase(dataset, "top", Role.Top, { games: 20_000, wins: 11_000 });
        setBase(dataset, "jungle", Role.Jungle, { games: 20_000, wins: 9600 });
        dataset.championData.top!.statsByRole[Role.Top].synergy[Role.Jungle][
            "jungle"
        ] = { championKey: "jungle", ...topPage };
        dataset.championData.jungle!.statsByRole[Role.Jungle].synergy[Role.Top][
            "top"
        ] = { championKey: "top", ...junglePage };
        return dataset;
    }
    const larger = { games: 3000, wins: 1740 };
    const smaller = { games: 1000, wins: 560 };

    // Base rates predict odds of (0.55 / 0.45) * (0.48 / 0.52) = 44 / 39.
    const expectedRating = rating(0.55) + rating(0.48);
    const expectedWinrate = 44 / 83;
    const prior = getDuoPriorGames(Role.Top, Role.Jungle, 1000);
    // The two pages averaged: 1150 wins in 2000 games, 57.5%.
    const shrunk = (1150 + prior * expectedWinrate) / (2000 + prior);

    test("averages the two pages, each read from its own page", () => {
        for (const [topPage, junglePage] of [
            [larger, smaller],
            [smaller, larger],
        ] as const) {
            const dataset = duo(topPage, junglePage);
            for (const pair of [
                analyzeDuoPair(
                    dataset,
                    Role.Top,
                    "top",
                    Role.Jungle,
                    "jungle",
                    1000,
                ),
                // The same pair named from the other side.
                analyzeDuoPair(
                    dataset,
                    Role.Jungle,
                    "jungle",
                    Role.Top,
                    "top",
                    1000,
                ),
            ]) {
                expect(pair.expectedWinrate).toBeCloseTo(expectedWinrate, 12);
                expect(pair.result.games).toBe(2000);
                expect(pair.result.rating).toBeCloseTo(
                    rating(shrunk) - expectedRating,
                    9,
                );
                // The larger of the two views, whichever page it is on.
                expect(pair.maxViewGames).toBe(3000);
            }
        }
        // Shrinking takes back part of the lead of 57.5% over the expected
        // 53.0% (31.56 rating), whatever the prior of the role pair.
        expect(rating(shrunk) - expectedRating).toBeGreaterThan(0);
        expect(rating(shrunk) - expectedRating).toBeLessThan(31.56);
    });

    test("the wins shown are the pair's deviation from its base rates, at a 50% base", () => {
        const { result } = analyzeDuoPair(
            duo(larger, smaller),
            Role.Top,
            "top",
            Role.Jungle,
            "jungle",
            1000,
        );
        // Not shrunk: 57.5% against the expected 53.0% is 31.56 rating,
        // shown as 54.5% of the 2000 games.
        expect(rating(0.575) - expectedRating).toBeCloseTo(31.556, 3);
        expect(result.wins).toBeCloseTo(
            winrate(rating(0.575) - expectedRating) * 2000,
            9,
        );
        expect(result.wins).toBeCloseTo(1090.58, 2);
    });
});

describe("analyzeDraft", () => {
    // One champion per team, no pair cells. The current patch and the 30
    // days differ in games and in win rate for both.
    const champions = [
        { key: "ally", games: { [Role.Top]: 1 } },
        { key: "enemy", games: { [Role.Top]: 1 } },
    ];
    const full = syntheticDataset({ champions });
    setBase(full, "ally", Role.Top, { games: 20_000, wins: 10_400 });
    setBase(full, "enemy", Role.Top, { games: 30_000, wins: 14_400 });
    const current = syntheticDataset({ champions });
    setBase(current, "ally", Role.Top, { games: 3000, wins: 1680 });
    setBase(current, "enemy", Role.Top, { games: 1000, wins: 440 });
    const team = new Map([[Role.Top, "ally"]]);
    const enemy = new Map([[Role.Top, "enemy"]]);

    test("both teams' champion terms are the current patch shrunk toward the 30-day rate", () => {
        const result = analyzeDraft(current, full, team, enemy, {
            riskLevel: "medium",
            ignoreChampionWinrates: false,
            minGames: 0,
        });
        // 1000 prior games at the 30-day rate:
        // ally (1680 + 1000 * 0.52) / 4000 = 55%,
        // enemy (440 + 1000 * 0.48) / 2000 = 46%.
        const [allyRow] = result.allyChampionRating.championResults;
        expect(allyRow).toEqual({
            role: Role.Top,
            championKey: "ally",
            rating: expect.closeTo(rating(0.55), 9),
            wins: 1680,
            games: 3000,
        });
        const [enemyRow] = result.enemyChampionRating.championResults;
        expect(enemyRow).toEqual({
            role: Role.Top,
            championKey: "enemy",
            rating: expect.closeTo(rating(0.46), 9),
            wins: 440,
            games: 1000,
        });
        expect(result.allyChampionRating.totalRating).toBeCloseTo(34.86, 2);
        expect(result.enemyChampionRating.totalRating).toBeCloseTo(-27.854, 2);

        // A matchup without games adds nothing: the total is the difference
        // of the two champion terms.
        expect(result.matchupRating.totalRating).toBeCloseTo(0, 9);
        expect(result.totalRating).toBeCloseTo(rating(0.55) - rating(0.46), 9);
        expect(result.winrate).toBeCloseTo(0.5893, 4);
    });

    test("ignoring champion win rates leaves both champion terms out", () => {
        const result = analyzeDraft(current, full, team, enemy, {
            riskLevel: "medium",
            ignoreChampionWinrates: true,
            minGames: 0,
        });
        expect(result.allyChampionRating.championResults).toEqual([]);
        expect(result.enemyChampionRating.championResults).toEqual([]);
        expect(result.totalRating).toBeCloseTo(0, 9);
    });
});
