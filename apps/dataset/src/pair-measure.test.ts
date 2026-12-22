import { describe, expect, test } from "bun:test";
import { defaultChampionRoleData } from "@draftgap/core/src/models/dataset/ChampionRoleData";
import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import { ROLES, Role } from "@draftgap/core/src/models/Role";
import {
    RANK_OFFSETS_FIT_VERSION,
    withRankOffsets,
} from "@draftgap/core/src/draft/rank-offsets";
import { rolePairKey } from "@draftgap/core/src/draft/role-pair-priors";
import { ratingToWinrate } from "@draftgap/core/src/rating/ratings";
import {
    bootstrapPriorGames,
    collectCells,
    hasPairTables,
    priorGamesFromTau,
    randomEffectsTau,
    seededRandom,
    type Cell,
} from "./pair-measure";

const GAMES = 50_000;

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

describe("bootstrapPriorGames", () => {
    test("resamples champions, is repeatable, and brackets the estimate", () => {
        const names = ["a", "b", "c", "d", "e", "f", "g", "h"];
        const random = seededRandom(7);
        const cells: Cell[] = [];
        for (let i = 0; i < names.length; i++) {
            for (let j = i + 1; j < names.length; j++) {
                cells.push(cell((random() - 0.5) * 60, 9, names[i], names[j]));
            }
        }
        const byPair = new Map([["0-0", cells]]);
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
});
