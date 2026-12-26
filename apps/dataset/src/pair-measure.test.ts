import { describe, expect, test } from "bun:test";
import { defaultChampionRoleData } from "@draftgap/core/src/models/dataset/ChampionRoleData";
import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import { ROLES, Role } from "@draftgap/core/src/models/Role";
import {
    RANK_OFFSETS_FIT_VERSION,
    withRankOffsets,
} from "@draftgap/core/src/draft/rank-offsets";
import { rolePairKey } from "@draftgap/core/src/draft/role-pair-priors";
import {
    seeded,
    syntheticDataset,
    type SyntheticChampion,
} from "@draftgap/core/src/draft/testing/synthetic-dataset";
import { ratingToWinrate } from "@draftgap/core/src/rating/ratings";
import {
    bootstrapPriorGames,
    collectCells,
    hasPairTables,
    measure,
    priorGamesFromTau,
    quantile,
    randomEffectsTau,
    roundSignificant,
    seededRandom,
    type Cell,
} from "./pair-measure";

const GAMES = 50_000;
// Written out here, not imported: the expected numbers below must not follow
// a change of the constant in the module under test.
const RATING_PER_LOGIT = 400 / Math.LN10;
// The rating step that moves a 50% win rate by one percentage point (a
// logit of 0.04, the slope of the win rate there being a quarter).
const ONE_POINT = 0.04 * RATING_PER_LOGIT;
// 0.25 / tau^2 with tau in win rate, for a spread given in rating.
const priorGamesOf = (tau: number) => 0.25 / (tau / ONE_POINT / 100) ** 2;

// Three top laners and one support, all at 50%. effects[a][b] is the real
// matchup effect of a against b (rating); offsets are planted view offsets.
function dataset(
    effects: Record<string, Record<string, number>>,
    offsets: Record<string, number> = {},
) {
    const roles: Record<string, Role> = {
        a: Role.Top,
        b: Role.Top,
        c: Role.Top,
        s: Role.Support,
    };
    const result: Dataset = {
        version: "synthetic",
        date: "2026-01-01",
        championData: {},
        itemData: {},
        runeData: {},
        runePathData: {},
        statShardData: {},
        summonerSpellData: {},
    };
    const effect = (a: string, b: string) =>
        effects[a]?.[b] ?? -(effects[b]?.[a] ?? 0);
    for (const [key, role] of Object.entries(roles)) {
        const statsByRole = Object.fromEntries(
            ROLES.map((r) => [r, defaultChampionRoleData()]),
        ) as Dataset["championData"][string]["statsByRole"];
        statsByRole[role].games = GAMES;
        statsByRole[role].wins = GAMES / 2;
        for (const [other, otherRole] of Object.entries(roles)) {
            if (other === key) continue;
            statsByRole[role].matchup[otherRole][other] = {
                championKey: other,
                games: GAMES / 10,
                wins:
                    (GAMES / 10) *
                    ratingToWinrate(effect(key, other) + (offsets[other] ?? 0)),
            };
            if (otherRole !== role) {
                statsByRole[role].synergy[otherRole][other] = {
                    championKey: other,
                    games: GAMES / 10,
                    wins: (GAMES / 10) * ratingToWinrate(7),
                };
            }
        }
        result.championData[key] = {
            id: key,
            key,
            name: key,
            i18n: {},
            statsByRole,
        };
    }
    return result;
}

function cell(deviation: number, variance: number, a = "a", b = "b") {
    return {
        championKey: a,
        otherChampionKey: b,
        deviation,
        variance,
        games: 1,
        winrate: 0.5,
        otherViewWinrate: 0.5,
        viewGames: [1, 1],
        expectedWinrate: 0.5,
    } satisfies Cell;
}

describe("collectCells", () => {
    const effects = { a: { b: 30, c: -10, s: 5 }, b: { c: 20, s: -5 } };

    test("counts every pair once, by role pair, with the deviation from base rates", () => {
        const cells = collectCells(dataset(effects), "matchup");
        const lane = cells.get(rolePairKey(Role.Top, Role.Top))!;
        expect(lane).toHaveLength(3);
        const ab = lane.find(
            (c) => c.championKey === "a" && c.otherChampionKey === "b",
        )!;
        expect(ab.deviation).toBeCloseTo(30, 6);
        expect(ab.viewGames).toEqual([GAMES / 10, GAMES / 10]);
        expect(ab.winrate).toBeCloseTo(ab.otherViewWinrate, 9);
        expect(cells.get(rolePairKey(Role.Top, Role.Support))).toHaveLength(3);

        const duos = collectCells(dataset(effects), "synergy");
        expect(duos.get(rolePairKey(Role.Top, Role.Top))).toBeUndefined();
        const duo = duos.get(rolePairKey(Role.Top, Role.Support))!;
        expect(duo).toHaveLength(3);
        expect(duo[0]!.deviation).toBeCloseTo(7, 6);
    });

    test("skips cells below the minimum games", () => {
        const cells = collectCells(dataset(effects), "matchup", GAMES);
        expect(cells.size).toBe(0);
    });

    test("measures centred views when the dataset carries rank offsets", () => {
        const planted = { a: 24, b: 0, c: -12, s: 0 };
        const stored = dataset(effects, planted);
        const find = (data: Dataset) =>
            collectCells(data, "matchup")
                .get(rolePairKey(Role.Top, Role.Top))!
                .find(
                    (c) => c.championKey === "a" && c.otherChampionKey === "b",
                )!;
        // Stored views: half the difference of the two offsets leaks in.
        expect(find(stored).deviation).toBeCloseTo(30 - 12, 0);
        expect(find(stored).winrate).not.toBeCloseTo(
            find(stored).otherViewWinrate,
            3,
        );

        const corrected = withRankOffsets(stored, {
            version: stored.version,
            date: stored.date,
            fit: RANK_OFFSETS_FIT_VERSION,
            byChampion: Object.fromEntries(
                Object.entries(planted).map(([key, offset]) => [
                    key,
                    ROLES.map((role) =>
                        role === (key === "s" ? Role.Support : Role.Top)
                            ? offset
                            : 0,
                    ),
                ]),
            ),
        });
        expect(find(corrected).deviation).toBeCloseTo(30, 6);
        expect(find(corrected).winrate).toBeCloseTo(
            find(corrected).otherViewWinrate,
            9,
        );
    });

    test("a cell's noise is that of the larger view at the expected win rate", () => {
        // "a" wins 60% overall, "s" 50%, so base rates predict 60% for "a"
        // in both tables. The two pages hold different games.
        const data = dataset({});
        const a = data.championData.a!.statsByRole[Role.Top];
        const s = data.championData.s!.statsByRole[Role.Support];
        a.wins = GAMES * 0.6;
        a.matchup[Role.Support].s = {
            championKey: "s",
            games: 4000,
            wins: 2600,
        };
        s.matchup[Role.Top].a = { championKey: "a", games: 1000, wins: 300 };
        a.synergy[Role.Support].s = {
            championKey: "s",
            games: 1000,
            wins: 640,
        };
        s.synergy[Role.Top].a = { championKey: "a", games: 3000, wins: 1860 };
        const find = (kind: "matchup" | "synergy") =>
            collectCells(data, kind)
                .get(rolePairKey(Role.Top, Role.Support))!
                .find(
                    (c) => c.championKey === "a" && c.otherChampionKey === "s",
                )!;

        // Matchup: 2600 wins on the own page and 1000 - 300 on the other
        // make 1650 of 2500 averaged games, 66% against the expected 60%.
        const matchup = find("matchup");
        expect(matchup.viewGames).toEqual([4000, 1000]);
        expect(matchup.games).toBe(2500);
        expect(matchup.winrate).toBeCloseTo(0.65, 12);
        expect(matchup.otherViewWinrate).toBeCloseTo(0.7, 12);
        expect(matchup.expectedWinrate).toBeCloseTo(0.6, 12);
        expect(matchup.deviation).toBeCloseTo(
            RATING_PER_LOGIT * Math.log(0.66 / 0.34 / (0.6 / 0.4)),
            9,
        );
        // A rate over n games has the logit variance 1 / (n p (1 - p)):
        // 4000 games, the larger view, at p = 0.6.
        expect(matchup.variance).toBeCloseTo(
            RATING_PER_LOGIT ** 2 / (4000 * 0.6 * 0.4),
            9,
        );

        // Duo: both pages count wins of the pair, 1250 of 2000 averaged
        // games; the larger view is the other page's.
        const duo = find("synergy");
        expect(duo.viewGames).toEqual([1000, 3000]);
        expect(duo.games).toBe(2000);
        expect(duo.winrate).toBeCloseTo(0.64, 12);
        expect(duo.otherViewWinrate).toBeCloseTo(0.62, 12);
        expect(duo.expectedWinrate).toBeCloseTo(0.6, 12);
        expect(duo.deviation).toBeCloseTo(
            RATING_PER_LOGIT * Math.log(0.625 / 0.375 / (0.6 / 0.4)),
            9,
        );
        expect(duo.variance).toBeCloseTo(
            RATING_PER_LOGIT ** 2 / (3000 * 0.6 * 0.4),
            9,
        );
    });

    test("tells a dataset without pair tables apart", () => {
        const full = dataset(effects);
        expect(hasPairTables(full)).toBe(true);
        const bare = dataset(effects);
        for (const champion of Object.values(bare.championData)) {
            for (const role of ROLES) {
                const stats = champion.statsByRole[role];
                stats.matchup = {} as typeof stats.matchup;
                stats.synergy = {} as typeof stats.synergy;
            }
        }
        expect(hasPairTables(bare)).toBe(false);
    });
});

describe("randomEffectsTau", () => {
    const cells = [
        cell(12, 4),
        cell(-9, 9),
        cell(3, 2),
        cell(-15, 6),
        cell(20, 12),
    ];

    test("is zero when the spread is no more than sampling noise", () => {
        expect(randomEffectsTau([cell(1, 100), cell(-1, 100)])).toBe(0);
        expect(randomEffectsTau([cell(5, 1)])).toBe(0);
        expect(priorGamesFromTau(0)).toBe(100_000);
    });

    test("a positive spread, worked by hand", () => {
        // Weights 1 / variance: 1, 1, 1/2, 1/2. Their sum is 3, the sum of
        // their squares 2.5.
        // Weighted mean: (8 - 6 + 16 / 2 - 8 / 2) / 3 = 2 (unweighted: 2.5).
        // Q = 6^2 + 8^2 + 14^2 / 2 + 10^2 / 2 = 248, with 3 degrees of
        // freedom.
        // tau^2 = (248 - 3) / (3 - 2.5 / 3) = 245 * 6 / 13 = 1470 / 13.
        const tau = randomEffectsTau([
            cell(8, 1),
            cell(-6, 1),
            cell(16, 2),
            cell(-8, 2),
        ]);
        expect(tau).toBeCloseTo(Math.sqrt(1470 / 13), 10);
        expect(tau).toBeCloseTo(10.634, 3);
    });

    test("counting a cell k times equals repeating it k times", () => {
        const times = [2, 0, 1, 3, 1];
        const repeated = cells.flatMap((c, i) =>
            Array.from({ length: times[i]! }, () => c),
        );
        expect(
            randomEffectsTau(cells, (c) => times[cells.indexOf(c)]!),
        ).toBeCloseTo(randomEffectsTau(repeated), 10);
        expect(randomEffectsTau(cells, () => 1)).toBeCloseTo(
            randomEffectsTau(cells),
            10,
        );
    });
});

describe("priorGamesFromTau", () => {
    test("is 0.25 / tau^2 games for a spread tau in win rate at 50%", () => {
        expect(ratingToWinrate(ONE_POINT) - 0.5).toBeCloseTo(0.01, 4);
        // A real spread of one percentage point equals the sampling sd of a
        // 50% rate over 0.25 / 0.01^2 games.
        expect(priorGamesFromTau(ONE_POINT)).toBeCloseTo(2500, 6);
        expect(priorGamesFromTau(2 * ONE_POINT)).toBeCloseTo(625, 6);
        expect(priorGamesFromTau(ONE_POINT / 2)).toBeCloseTo(10_000, 6);
        // A tenth of a point would be 250,000 games: capped.
        expect(priorGamesFromTau(ONE_POINT / 10)).toBe(100_000);
    });

    test("table entries are rounded to two significant figures", () => {
        expect(roundSignificant(544, 2)).toBe(540);
        expect(roundSignificant(545, 2)).toBe(550);
        expect(roundSignificant(1549, 2)).toBe(1500);
        expect(roundSignificant(6950, 2)).toBe(7000);
        expect(roundSignificant(22_499, 2)).toBe(22_000);
        expect(roundSignificant(100_000, 2)).toBe(100_000);
    });
});

describe("measure", () => {
    // 40 top laners and 40 supports with their own base rates. Every pair
    // has a real effect drawn with the planted spread of its kind, and every
    // cell is a binomial draw at the rate the bases and the effect give.
    const PLANTED = { lane: 12, cross: 6, duo: 5 };
    function plantedWorld(seed: number) {
        const random = seeded(seed);
        const champions: SyntheticChampion[] = [Role.Top, Role.Support].flatMap(
            (role) =>
                Array.from({ length: 40 }, (_, i) => ({
                    key: `c${role}-${i}`,
                    games: { [role]: 400_000 },
                    base: { [role]: random.normal() * 12 },
                })),
        );
        return syntheticDataset({
            champions,
            pairGames: (_, __, kind) => (kind === "duo" ? 12_000 : 4000),
            effect: (a, b, kind) =>
                random.normal() *
                (kind === "duo"
                    ? PLANTED.duo
                    : a.role === b.role
                      ? PLANTED.lane
                      : PLANTED.cross),
            wins: (games, rate) => random.binomial(games, rate),
        });
    }

    test("gives back a planted spread, as prior games, from cells with binomial noise", () => {
        // In rating the planted spreads stand for these prior games.
        expect(priorGamesOf(PLANTED.lane)).toBeCloseTo(838.3, 1);
        expect(priorGamesOf(PLANTED.cross)).toBeCloseTo(3353.1, 1);
        expect(priorGamesOf(PLANTED.duo)).toBeCloseTo(4828.5, 1);

        for (const seed of [1, 2, 3]) {
            const world = plantedWorld(seed);
            const matchups = measure(collectCells(world, "matchup"));
            const duos = measure(collectCells(world, "synergy"));
            const lane = matchups.get(rolePairKey(Role.Top, Role.Top))!;
            const cross = matchups.get(rolePairKey(Role.Top, Role.Support))!;
            const duo = duos.get(rolePairKey(Role.Top, Role.Support))!;
            expect(lane.cells).toBe(780);
            expect(cross.cells).toBe(1600);
            expect(duo.cells).toBe(1600);

            // These cells give the spread to about 3% (one sd over many
            // seeds), and the prior games to twice that.
            for (const [measured, planted] of [
                [lane, PLANTED.lane],
                [cross, PLANTED.cross],
                [duo, PLANTED.duo],
            ] as const) {
                expect(measured.tau / planted).toBeGreaterThan(0.9);
                expect(measured.tau / planted).toBeLessThan(1.1);
                expect(measured.priorGames).toBeCloseTo(
                    priorGamesOf(measured.tau),
                    6,
                );
                expect(
                    measured.priorGames / priorGamesOf(planted),
                ).toBeGreaterThan(0.8);
                expect(
                    measured.priorGames / priorGamesOf(planted),
                ).toBeLessThan(1.25);
            }
        }
    });
});

describe("bootstrapPriorGames", () => {
    const names = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const random = seededRandom(7);
    const cells: Cell[] = [];
    for (let i = 0; i < names.length; i++) {
        for (let j = i + 1; j < names.length; j++) {
            cells.push(cell((random() - 0.5) * 60, 9, names[i], names[j]));
        }
    }
    const byPair = new Map([["0-0", cells]]);

    test("resamples champions, is repeatable, and brackets the estimate", () => {
        const run = () =>
            bootstrapPriorGames(byPair, names, 200, seededRandom(1)).get(
                "0-0",
            )!;
        const [low, high] = run();
        expect(run()).toEqual([low, high]);
        const estimate = priorGamesFromTau(randomEffectsTau(cells));
        expect(low).toBeLessThan(estimate);
        expect(high).toBeGreaterThan(estimate);
    });

    test("the interval is the 5% and 95% points of the resampled values", () => {
        expect(quantile([1, 2, 3, 4, 5], 0.05)).toBeCloseTo(1.2, 12);
        expect(quantile([1, 2, 3, 4, 5], 0.95)).toBeCloseTo(4.8, 12);
        expect(quantile([10, 20], 0.5)).toBe(15);
        expect(quantile([7], 0.95)).toBe(7);

        // The same draws made here, with every cell written out as often as
        // its two champions were drawn. With 201 rounds the 5% and 95%
        // points are the 11th and the 191st value, no interpolation.
        const rounds = 201;
        const draw = seededRandom(1);
        const values: number[] = [];
        for (let round = 0; round < rounds; round++) {
            const times = new Map<string, number>();
            for (let i = 0; i < names.length; i++) {
                const name = names[Math.floor(draw() * names.length)]!;
                times.set(name, (times.get(name) ?? 0) + 1);
            }
            const resampled = cells.flatMap((c) =>
                Array.from(
                    {
                        length:
                            (times.get(c.championKey) ?? 0) *
                            (times.get(c.otherChampionKey) ?? 0),
                    },
                    () => c,
                ),
            );
            values.push(priorGamesFromTau(randomEffectsTau(resampled)));
        }
        values.sort((a, b) => a - b);
        // Nearby points differ, so another level would show.
        expect(values[10]!).toBeLessThan(values[20]!);
        expect(values[190]!).toBeGreaterThan(values[180]!);

        const [low, high] = bootstrapPriorGames(
            byPair,
            names,
            rounds,
            seededRandom(1),
        ).get("0-0")!;
        expect(low).toBeCloseTo(values[10]!, 6);
        expect(high).toBeCloseTo(values[190]!, 6);
    });
});
