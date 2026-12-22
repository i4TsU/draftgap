import { describe, expect, test } from "bun:test";
import {
    MIN_OFFSET_GAMES,
    OFFSET_PRIOR_GAMES,
    RANK_OFFSETS_FIT_VERSION,
    fitRankOffsets,
    getRankOffset,
    rankOffsetsMatchDataset,
    shiftStats,
    withRankOffsets,
    type RankOffsets,
} from "./rank-offsets";
import { defaultChampionRoleData } from "../models/dataset/ChampionRoleData";
import { Dataset } from "../models/dataset/Dataset";
import { Role, ROLES } from "../models/Role";
import { ratingToWinrate, winrateToRating } from "../rating/ratings";

// A small synthetic world: two champions per role, each playing only that
// role. Every number is a rating (400 * log10 odds).
type Champion = {
    key: string;
    role: Role;
    // Own-page strength.
    base: number;
    // Planted view offset: the other pages see this champion weaker by this.
    offset: number;
    games: number;
};

const CELL_GAMES = 20_000;
const BIG = 10_000_000;

function champions(
    overrides: Record<string, Partial<Champion>> = {},
): Champion[] {
    return ROLES.flatMap((role) =>
        ["a", "b"].map((suffix, i) => {
            const key = `${role}${suffix}`;
            return {
                key,
                role,
                base: (role - 2) * 6 + (i === 0 ? 4 : -4),
                offset: 0,
                games: BIG,
                ...overrides[key],
            };
        }),
    );
}

// effect(a, b): the real matchup effect of a against b, antisymmetric.
function world(
    list: Champion[],
    effect: (a: Champion, b: Champion) => number = () => 0,
) {
    const dataset: Dataset = {
        version: "synthetic",
        date: "2026-01-01",
        championData: {},
        itemData: {},
        runeData: {},
        runePathData: {},
        statShardData: {},
        summonerSpellData: {},
    };
    for (const champion of list) {
        const statsByRole = Object.fromEntries(
            ROLES.map((role) => [role, defaultChampionRoleData()]),
        ) as Dataset["championData"][string]["statsByRole"];
        const own = statsByRole[champion.role];
        own.games = champion.games;
        own.wins = champion.games * ratingToWinrate(champion.base);
        for (const other of list) {
            if (other.key === champion.key) continue;
            // The page counts its own champion's rated players against
            // anyone on the other champion, hence the other's offset.
            own.matchup[other.role][other.key] = {
                championKey: other.key,
                games: CELL_GAMES,
                wins:
                    CELL_GAMES *
                    ratingToWinrate(
                        champion.base -
                            other.base +
                            effect(champion, other) +
                            other.offset,
                    ),
            };
            if (other.role !== champion.role) {
                own.synergy[other.role][other.key] = {
                    championKey: other.key,
                    games: CELL_GAMES,
                    wins:
                        CELL_GAMES *
                        ratingToWinrate(champion.base + other.base + 3),
                };
            }
        }
        dataset.championData[champion.key] = {
            id: champion.key,
            key: champion.key,
            name: champion.key,
            i18n: {},
            statsByRole,
        };
    }
    return dataset;
}

function plantedOffsets(dataset: Dataset, list: Champion[]) {
    const byChampion: RankOffsets["byChampion"] = {};
    for (const champion of list) {
        const offsets = ROLES.map(() => 0);
        offsets[champion.role] = champion.offset;
        byChampion[champion.key] = offsets;
    }
    return {
        version: dataset.version,
        date: dataset.date,
        fit: RANK_OFFSETS_FIT_VERSION,
        byChampion,
    } satisfies RankOffsets;
}

function shrunk(rating: number, games: number) {
    return (rating * games) / (games + OFFSET_PRIOR_GAMES);
}

describe("fitRankOffsets", () => {
    test("recovers a planted offset, shrunk by games / (games + prior)", () => {
        const list = champions({
            "0a": { offset: 21, games: 6_000 },
            "3b": { offset: -9, games: 250_000 },
            "4a": { offset: 14 },
        });
        const offsets = fitRankOffsets(world(list))!;
        for (const champion of list) {
            const fitted = offsets.byChampion[champion.key]!;
            expect(fitted).toHaveLength(ROLES.length);
            expect(fitted[champion.role]).toBeCloseTo(
                shrunk(champion.offset, champion.games),
                5,
            );
            // Roles the champion is not played in get no offset.
            for (const role of ROLES) {
                if (role !== champion.role) expect(fitted[role]).toBe(0);
            }
        }
    });

    test("fits nothing below the games floor", () => {
        const list = champions({
            "1a": { offset: 30, games: MIN_OFFSET_GAMES - 1 },
            "1b": { offset: 30, games: MIN_OFFSET_GAMES },
        });
        const offsets = fitRankOffsets(world(list))!;
        expect(offsets.byChampion["1a"]![Role.Jungle]).toBe(0);
        expect(offsets.byChampion["1b"]![Role.Jungle]).toBeCloseTo(
            shrunk(30, MIN_OFFSET_GAMES),
            5,
        );
    });

    test("the result is plain data tied to the dataset it was fitted on", () => {
        const dataset = world(champions({ "2a": { offset: 10 } }));
        const before = JSON.stringify(dataset);
        const offsets = fitRankOffsets(dataset)!;
        // The fit does not touch the dataset.
        expect(JSON.stringify(dataset)).toBe(before);
        expect(dataset.rankOffsets).toBeUndefined();

        expect(JSON.parse(JSON.stringify(offsets))).toEqual(offsets);
        expect(structuredClone(offsets)).toEqual(offsets);
        expect(offsets.version).toBe(dataset.version);
        expect(offsets.date).toBe(dataset.date);
        expect(offsets.fit).toBe(RANK_OFFSETS_FIT_VERSION);
        expect(rankOffsetsMatchDataset(dataset, offsets)).toBe(true);
    });

    test("returns undefined when there is nothing to fit", () => {
        const noChampions = world([]);
        expect(fitRankOffsets(noChampions)).toBeUndefined();

        // The current-patch dataset is published without pair tables.
        const noTables = world(champions());
        for (const champion of Object.values(noTables.championData)) {
            for (const role of ROLES) {
                champion.statsByRole[role].matchup =
                    {} as (typeof champion.statsByRole)[Role]["matchup"];
            }
        }
        expect(fitRankOffsets(noTables)).toBeUndefined();

        const tooFewGames = world(
            champions(
                Object.fromEntries(
                    champions().map((c) => [c.key, { games: 100 }]),
                ),
            ),
        );
        expect(fitRankOffsets(tooFewGames)).toBeUndefined();
    });
});

describe("withRankOffsets", () => {
    test("attaches matching offsets on a shallow copy", () => {
        const dataset = world(champions({ "2a": { offset: 10 } }));
        const offsets = fitRankOffsets(dataset)!;
        const attached = withRankOffsets(dataset, offsets);
        expect(attached).not.toBe(dataset);
        expect(attached.rankOffsets).toBe(offsets);
        expect(attached.championData).toBe(dataset.championData);
        expect(dataset.rankOffsets).toBeUndefined();
        expect(getRankOffset(attached, "2a", Role.Middle)).toBeCloseTo(
            shrunk(10, BIG),
            5,
        );
        expect(getRankOffset(attached, "2a", Role.Top)).toBe(0);
        expect(getRankOffset(attached, "missing", Role.Top)).toBe(0);
        expect(getRankOffset(dataset, "2a", Role.Middle)).toBe(0);
    });

    test("does not attach offsets from another dataset or another fit", () => {
        const dataset = world(champions());
        const offsets = plantedOffsets(dataset, champions());
        expect(withRankOffsets(dataset, undefined)).toBe(dataset);
        expect(withRankOffsets(dataset, { ...offsets, date: "later" })).toBe(
            dataset,
        );
        expect(withRankOffsets(dataset, { ...offsets, version: "x" })).toBe(
            dataset,
        );
        expect(
            withRankOffsets(dataset, {
                ...offsets,
                fit: RANK_OFFSETS_FIT_VERSION + 1,
            }),
        ).toBe(dataset);
    });
});

describe("shiftStats", () => {
    test("moves the win rate by a rating and keeps the games", () => {
        const shifted = shiftStats({ wins: 600, games: 1000 }, -25);
        expect(shifted.games).toBe(1000);
        expect(winrateToRating(shifted.wins / shifted.games)).toBeCloseTo(
            winrateToRating(0.6) - 25,
            9,
        );
    });

    test("returns the stored stats when there is nothing to shift", () => {
        const stats = { wins: 600, games: 1000 };
        expect(shiftStats(stats, 0)).toBe(stats);
        const empty = { wins: 0, games: 0 };
        expect(shiftStats(empty, 12)).toBe(empty);
    });
});
