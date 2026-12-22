import { describe, expect, test } from "bun:test";
import {
    analyzeChampion,
    analyzeDraft,
    analyzeDuos,
    analyzeMatchups,
} from "./analysis";
import {
    MIN_OFFSET_GAMES,
    OFFSET_PRIOR_GAMES,
    RANK_NEUTRAL_BASE,
    RANK_OFFSETS_FIT_VERSION,
    centredMatchupViews,
    fitRankOffsets,
    getRankOffset,
    rankOffsetsMatchDataset,
    shiftStats,
    withRankOffsets,
    type RankOffsets,
} from "./rank-offsets";
import {
    CENTRED_MATCHUP_PRIOR_GAMES,
    MATCHUP_PRIOR_GAMES,
    getMatchupPriorGames,
    rolePairKey,
} from "./role-pair-priors";
import { getSuggestions } from "./suggestions";
import { defaultChampionRoleData } from "../models/dataset/ChampionRoleData";
import { Dataset } from "../models/dataset/Dataset";
import { Role, ROLES } from "../models/Role";
import { ratingToWinrate, winrateToRating } from "../rating/ratings";
import { priorGamesByRiskLevel } from "../risk/risk-level";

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

// Antisymmetric effects that sum to zero over a champion's nine opponents:
// the effect depends only on how far apart the two champions sit on a ring.
const RING_EFFECTS = [0, 14, -6, 9, -11, 0, 11, -9, 6, -14];
function ringEffect(a: Champion, b: Champion) {
    const position = (c: Champion) =>
        c.role * 2 + (c.key.endsWith("b") ? 1 : 0);
    return RING_EFFECTS[(position(b) - position(a) + 10) % 10]!;
}

const PRIOR = priorGamesByRiskLevel.medium;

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

describe("draft analysis with rank offsets", () => {
    test("the app runs on the own-page base until the owner decides", () => {
        expect(RANK_NEUTRAL_BASE).toBe(false);
    });

    test("a planted view offset leaks into every matchup term and is removed with offsets", () => {
        // No real matchup effects at all: every term should be zero.
        const list = champions({ "3a": { offset: 20 }, "4b": { offset: -12 } });
        const dataset = world(list);
        const corrected = withRankOffsets(
            dataset,
            plantedOffsets(dataset, list),
        );
        const candidate = new Map<Role, string>([[Role.Bottom, "3a"]]);

        for (const enemy of list.filter((c) => c.key !== "3a")) {
            const opponents = new Map<Role, string>([[enemy.role, enemy.key]]);
            const leaked = analyzeMatchups(
                dataset,
                candidate,
                opponents,
                PRIOR,
            ).totalRating;
            // Half the difference of the two offsets, shrunk towards zero.
            const expectedLeak = (enemy.offset - 20) / 2;
            expect(leaked).toBeLessThan(0);
            expect(Math.abs(leaked)).toBeLessThanOrEqual(
                Math.abs(expectedLeak) + 1e-6,
            );
            expect(Math.abs(leaked)).toBeGreaterThan(
                Math.abs(expectedLeak) * 0.7,
            );

            const centred = analyzeMatchups(
                corrected,
                candidate,
                opponents,
                PRIOR,
            );
            expect(centred.totalRating).toBeCloseTo(0, 8);
            // The unshrunk deviation shown in the decomposition is gone too.
            expect(centred.matchupResults[0]!.wins).toBeCloseTo(
                centred.matchupResults[0]!.games / 2,
                4,
            );
        }
    });

    test("with fitted offsets the mean matchup term over all opponents no longer carries the offset", () => {
        const list = champions({
            "3a": { offset: 20 },
            "0b": { offset: -15 },
            "4a": { offset: 9 },
        });
        const dataset = world(list, ringEffect);
        const corrected = withRankOffsets(dataset, fitRankOffsets(dataset));
        expect(corrected.rankOffsets).toBeDefined();

        const meanTerm = (data: Dataset, champion: Champion) => {
            const others = list.filter((c) => c.key !== champion.key);
            const total = others.reduce(
                (sum, enemy) =>
                    sum +
                    analyzeMatchups(
                        data,
                        new Map([[champion.role, champion.key]]),
                        new Map([[enemy.role, enemy.key]]),
                        PRIOR,
                    ).totalRating,
                0,
            );
            return total / others.length;
        };

        for (const key of ["3a", "0b", "4a"]) {
            const champion = list.find((c) => c.key === key)!;
            // Before: about minus half the champion's own offset per enemy
            // (plus a little from the other planted offsets).
            const before = meanTerm(dataset, champion);
            expect(Math.sign(before)).toBe(-Math.sign(champion.offset));
            expect(Math.abs(before)).toBeGreaterThan(
                Math.abs(champion.offset) * 0.3,
            );
            expect(Math.abs(meanTerm(corrected, champion))).toBeLessThan(0.3);
        }
        // A champion without an offset of its own is centred as well.
        const plain = list.find((c) => c.key === "2b")!;
        expect(Math.abs(meanTerm(corrected, plain))).toBeLessThan(0.3);
    });

    test("a candidate's matchup terms do not depend on a constant added to the opponents' view of it", () => {
        const base = champions();
        const moved = champions({ "1a": { offset: 25 } });
        const datasets = [base, moved].map((list) => {
            const dataset = world(list, ringEffect);
            return {
                dataset,
                corrected: withRankOffsets(dataset, fitRankOffsets(dataset)),
            };
        });
        const candidate = new Map<Role, string>([[Role.Jungle, "1a"]]);

        for (const enemy of base.filter((c) => c.key !== "1a")) {
            const opponents = new Map<Role, string>([[enemy.role, enemy.key]]);
            const term = (data: Dataset) =>
                analyzeMatchups(data, candidate, opponents, PRIOR).totalRating;

            // Uncorrected, the constant moves the term by about half of it.
            expect(
                term(datasets[0]!.dataset) - term(datasets[1]!.dataset),
            ).toBeGreaterThan(8);
            // Corrected, it does not (what is left is the offset's own
            // shrinkage at ten million games).
            expect(term(datasets[1]!.corrected)).toBeCloseTo(
                term(datasets[0]!.corrected),
                1,
            );
        }
    });

    test("without offsets the analysis reads the stored cells and the uncorrected prior", () => {
        const dataset = world(champions(), ringEffect);
        const views = centredMatchupViews(
            dataset,
            "0a",
            Role.Top,
            Role.Top,
            "0b",
        );
        expect(views.ally).toBe(
            dataset.championData["0a"]!.statsByRole[Role.Top].matchup[Role.Top][
                "0b"
            ]!,
        );
        expect(views.enemy).toBe(
            dataset.championData["0b"]!.statsByRole[Role.Top].matchup[Role.Top][
                "0a"
            ]!,
        );

        const row = analyzeMatchups(
            dataset,
            new Map([[Role.Top, "0a"]]),
            new Map([[Role.Support, "4a"]]),
            PRIOR,
        ).matchupResults[0]!;
        const a = dataset.championData["0a"]!.statsByRole[Role.Top];
        const b = dataset.championData["4a"]!.statsByRole[Role.Support];
        const expected =
            winrateToRating(a.wins / a.games) -
            winrateToRating(b.wins / b.games);
        const cell = a.matchup[Role.Support]["4a"]!;
        const reverse = b.matchup[Role.Top]["0a"]!;
        const wins = (cell.wins + reverse.games - reverse.wins) / 2;
        const prior = MATCHUP_PRIOR_GAMES[rolePairKey(Role.Top, Role.Support)];
        expect(row.rating).toBeCloseTo(
            winrateToRating(
                (wins + prior * ratingToWinrate(expected)) /
                    (CELL_GAMES + prior),
            ) - expected,
            10,
        );
    });

    test("with offsets the centred prior table is used, also where every offset is zero", () => {
        const list = champions();
        const dataset = world(list, ringEffect);
        const corrected = withRankOffsets(
            dataset,
            plantedOffsets(dataset, list),
        );
        const term = (data: Dataset) =>
            analyzeMatchups(
                data,
                new Map([[Role.Top, "0a"]]),
                new Map([[Role.Support, "4a"]]),
                PRIOR,
            ).totalRating;
        const shrinkWith = (prior: number) => {
            const a = list.find((c) => c.key === "0a")!;
            const b = list.find((c) => c.key === "4a")!;
            const expected =
                winrateToRating(ratingToWinrate(a.base)) -
                winrateToRating(ratingToWinrate(b.base));
            const observed = ratingToWinrate(
                a.base - b.base + ringEffect(a, b),
            );
            return (
                winrateToRating(
                    (CELL_GAMES * observed +
                        prior * ratingToWinrate(expected)) /
                        (CELL_GAMES + prior),
                ) - expected
            );
        };
        const key = rolePairKey(Role.Top, Role.Support);
        expect(term(dataset)).toBeCloseTo(
            shrinkWith(MATCHUP_PRIOR_GAMES[key]),
            8,
        );
        expect(term(corrected)).toBeCloseTo(
            shrinkWith(CENTRED_MATCHUP_PRIOR_GAMES[key]),
            8,
        );
        expect(Math.abs(term(corrected))).toBeLessThan(Math.abs(term(dataset)));
    });

    test("the centred table covers all 15 role pairs and scales with the risk level", () => {
        expect(Object.keys(CENTRED_MATCHUP_PRIOR_GAMES)).toHaveLength(15);
        for (const a of ROLES) {
            for (const b of ROLES) {
                const games = CENTRED_MATCHUP_PRIOR_GAMES[rolePairKey(a, b)];
                expect(games).toBeGreaterThan(0);
                expect(getMatchupPriorGames(a, b, PRIOR, true)).toBe(games);
                expect(getMatchupPriorGames(a, b, PRIOR / 2, true)).toBe(
                    games / 2,
                );
                expect(getMatchupPriorGames(a, b, PRIOR, false)).toBe(
                    MATCHUP_PRIOR_GAMES[rolePairKey(a, b)],
                );
                expect(getMatchupPriorGames(a, b, PRIOR)).toBe(
                    MATCHUP_PRIOR_GAMES[rolePairKey(a, b)],
                );
            }
        }
    });

    test("the draft total is still the exact inverse from the other team's side", () => {
        const list = champions({
            "3a": { offset: 20 },
            "0b": { offset: -15 },
            "1a": { offset: 7 },
        });
        const dataset = world(list, ringEffect);
        const corrected = withRankOffsets(
            dataset,
            plantedOffsets(dataset, list),
        );
        const team = new Map<Role, string>(ROLES.map((r) => [r, `${r}a`]));
        const enemy = new Map<Role, string>(ROLES.map((r) => [r, `${r}b`]));
        const config = {
            ignoreChampionWinrates: false,
            riskLevel: "medium" as const,
            minGames: 0,
        };
        const ours = analyzeDraft(corrected, corrected, team, enemy, config);
        const theirs = analyzeDraft(corrected, corrected, enemy, team, config);
        expect(theirs.totalRating).toBeCloseTo(-ours.totalRating, 9);
        expect(theirs.matchupRating.totalRating).toBeCloseTo(
            -ours.matchupRating.totalRating,
            9,
        );
        // Offsets change the matchup part only (own-page base).
        const plain = analyzeDraft(dataset, dataset, team, enemy, config);
        expect(ours.allyChampionRating).toEqual(plain.allyChampionRating);
        expect(ours.enemyChampionRating).toEqual(plain.enemyChampionRating);
        expect(ours.allyDuoRating).toEqual(plain.allyDuoRating);
        expect(ours.enemyDuoRating).toEqual(plain.enemyDuoRating);
        expect(ours.matchupRating.totalRating).not.toBeCloseTo(
            plain.matchupRating.totalRating,
            1,
        );
    });

    test("suggestions rank by the corrected matchup terms", () => {
        // "4a" and "4b" are equal apart from the base; "4b" has a negative
        // offset, which the uncorrected analysis counts as a matchup edge
        // against every enemy shown.
        const list = champions({
            "4a": { base: 0 },
            "4b": { base: -3, offset: -30 },
        });
        const dataset = world(list);
        const corrected = withRankOffsets(
            dataset,
            plantedOffsets(dataset, list),
        );
        const enemy = new Map<Role, string>([
            [Role.Top, "0a"],
            [Role.Jungle, "1a"],
            [Role.Middle, "2a"],
        ]);
        const config = {
            ignoreChampionWinrates: false,
            riskLevel: "medium" as const,
            minGames: 0,
        };
        const top = (data: Dataset) =>
            getSuggestions(data, data, new Map(), enemy, config).filter(
                (s) => s.role === Role.Support,
            )[0]!.championKey;
        expect(top(dataset)).toBe("4b");
        expect(top(corrected)).toBe("4a");
    });
});

describe("rank-neutral base (off in the app)", () => {
    const list = champions({
        "3a": { offset: 20 },
        "4a": { offset: -12 },
        "0b": { offset: 8 },
    });
    const dataset = world(list, ringEffect);
    const corrected = withRankOffsets(dataset, plantedOffsets(dataset, list));
    const team = new Map<Role, string>(ROLES.map((r) => [r, `${r}a`]));
    const enemy = new Map<Role, string>(ROLES.map((r) => [r, `${r}b`]));

    test("moves a champion's rating by minus half its offset", () => {
        for (const champion of list) {
            const own = analyzeChampion(
                corrected,
                corrected,
                champion.role,
                champion.key,
                PRIOR,
                false,
            );
            const neutral = analyzeChampion(
                corrected,
                corrected,
                champion.role,
                champion.key,
                PRIOR,
                true,
            );
            expect(neutral.rating).toBeCloseTo(
                own.rating - champion.offset / 2,
                8,
            );
            // The reported win rate follows the rating it explains.
            expect(winrateToRating(neutral.wins / neutral.games)).toBeCloseTo(
                winrateToRating(own.wins / own.games) - champion.offset / 2,
                8,
            );
        }
    });

    test("leaves the pair terms where the own-page base puts them", () => {
        const ownMatchups = analyzeMatchups(
            corrected,
            team,
            enemy,
            PRIOR,
            false,
        );
        const neutralMatchups = analyzeMatchups(
            corrected,
            team,
            enemy,
            PRIOR,
            true,
        );
        ownMatchups.matchupResults.forEach((row, i) => {
            // Shrinking happens on win rates, so the two agree closely but
            // not to the last digit.
            expect(neutralMatchups.matchupResults[i]!.rating).toBeCloseTo(
                row.rating,
                1,
            );
        });
        const ownDuos = analyzeDuos(corrected, team, PRIOR, false);
        const neutralDuos = analyzeDuos(corrected, team, PRIOR, true);
        ownDuos.duoResults.forEach((row, i) => {
            expect(neutralDuos.duoResults[i]!.rating).toBeCloseTo(
                row.rating,
                1,
            );
        });
        expect(
            analyzeMatchups(corrected, enemy, team, PRIOR, true).totalRating,
        ).toBeCloseTo(-neutralMatchups.totalRating, 9);
    });

    test("does nothing to a dataset without offsets", () => {
        expect(analyzeMatchups(dataset, team, enemy, PRIOR, true)).toEqual(
            analyzeMatchups(dataset, team, enemy, PRIOR, false),
        );
        expect(analyzeDuos(dataset, team, PRIOR, true)).toEqual(
            analyzeDuos(dataset, team, PRIOR, false),
        );
        expect(
            analyzeChampion(dataset, dataset, Role.Bottom, "3a", PRIOR, true),
        ).toEqual(
            analyzeChampion(dataset, dataset, Role.Bottom, "3a", PRIOR, false),
        );
    });
});
