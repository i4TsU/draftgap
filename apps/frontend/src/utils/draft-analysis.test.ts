/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import {
    analyzeDraft,
    analyzeDuos,
    analyzeMatchups,
    sumMatchupRatings,
} from "@draftgap/core/src/draft/analysis";
import {
    DUO_PRIOR_GAMES,
    MATCHUP_PRIOR_GAMES,
    ROLE_PAIR_PRIOR_REFERENCE_GAMES,
    getDuoPriorGames,
    getMatchupPriorGames,
    rolePairKey,
} from "@draftgap/core/src/draft/role-pair-priors";
import { getSuggestions } from "@draftgap/core/src/draft/suggestions";
import { Role, ROLES } from "@draftgap/core/src/models/Role";
import { defaultChampionRoleData } from "@draftgap/core/src/models/dataset/ChampionRoleData";
import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import { winrateToRating } from "@draftgap/core/src/rating/ratings";
import { priorGamesByRiskLevel } from "@draftgap/core/src/risk/risk-level";

const GAMES = 10000;

function matchupWins(roleA: Role, roleB: Role) {
    return roleA === roleB ? 5800 : 4800 + roleA * 20 + roleB * 10;
}

function duoWins(roleA: Role, roleB: Role) {
    return 5000 + (roleA + roleB) * 60;
}

// Every champion has a 50% winrate, so every expected rating is 0 and a pair
// with W wins shrunk with K prior games has winrate (W + K / 2) / (n + K).
function shrunkRating(wins: number, priorGames: number) {
    return winrateToRating((wins + priorGames * 0.5) / (GAMES + priorGames));
}

function fixture() {
    const team = new Map<Role, string>(
        ROLES.map((role) => [role, `ally-${role}`]),
    );
    const enemy = new Map<Role, string>(
        ROLES.map((role) => [role, `enemy-${role}`]),
    );
    const dataset: Dataset = {
        version: "5",
        date: "2026-10-21",
        championData: {},
        itemData: {},
        runeData: {},
        runePathData: {},
        statShardData: {},
        summonerSpellData: {},
    };
    for (const championKey of [...team.values(), ...enemy.values()]) {
        const statsByRole = Object.fromEntries(
            ROLES.map((role) => [
                role,
                { ...defaultChampionRoleData(), games: GAMES, wins: 5000 },
            ]),
        ) as Dataset["championData"][string]["statsByRole"];
        dataset.championData[championKey] = {
            id: championKey,
            key: championKey,
            name: championKey,
            i18n: {},
            statsByRole,
        };
    }
    for (const [roleA, keyA] of team) {
        for (const [roleB, keyB] of enemy) {
            const wins = matchupWins(roleA, roleB);
            dataset.championData[keyA].statsByRole[roleA].matchup[roleB][keyB] =
                {
                    championKey: keyB,
                    games: GAMES,
                    wins,
                };
            dataset.championData[keyB].statsByRole[roleB].matchup[roleA][keyA] =
                {
                    championKey: keyA,
                    games: GAMES,
                    wins: GAMES - wins,
                };
        }
    }
    for (const [roleA, keyA] of team) {
        for (const [roleB, keyB] of team) {
            if (roleA === roleB) continue;
            dataset.championData[keyA].statsByRole[roleA].synergy[roleB][keyB] =
                {
                    championKey: keyB,
                    games: GAMES,
                    wins: duoWins(roleA, roleB),
                };
        }
    }
    return { dataset, team, enemy };
}

describe("role-pair prior tables", () => {
    const crossRolePairs = ROLES.flatMap((a) =>
        ROLES.filter((b) => b > a).map((b) => [a, b] as const),
    );
    const allPairs = ROLES.flatMap((a) =>
        ROLES.filter((b) => b >= a).map((b) => [a, b] as const),
    );

    test("matchup table covers all 15 role pairs with positive, symmetric values", () => {
        expect(Object.keys(MATCHUP_PRIOR_GAMES)).toHaveLength(15);
        for (const [a, b] of allPairs) {
            const games = MATCHUP_PRIOR_GAMES[rolePairKey(a, b)];
            expect(games).toBeGreaterThan(0);
            expect(getMatchupPriorGames(a, b, 1000)).toBe(
                getMatchupPriorGames(b, a, 1000),
            );
        }
    });

    test("duo table covers the 10 cross-role pairs with positive, symmetric values", () => {
        expect(Object.keys(DUO_PRIOR_GAMES)).toHaveLength(10);
        for (const role of ROLES) {
            expect(DUO_PRIOR_GAMES[rolePairKey(role, role)]).toBeUndefined();
        }
        for (const [a, b] of crossRolePairs) {
            expect(DUO_PRIOR_GAMES[rolePairKey(a, b)]).toBeGreaterThan(0);
            expect(getDuoPriorGames(a, b, 1000)).toBe(
                getDuoPriorGames(b, a, 1000),
            );
        }
    });

    test("the medium risk level uses the tables unscaled", () => {
        expect(ROLE_PAIR_PRIOR_REFERENCE_GAMES).toBe(
            priorGamesByRiskLevel.medium,
        );
        expect(
            getMatchupPriorGames(
                Role.Top,
                Role.Top,
                priorGamesByRiskLevel.medium,
            ),
        ).toBe(MATCHUP_PRIOR_GAMES[rolePairKey(Role.Top, Role.Top)]);
    });

    test.each(Object.entries(priorGamesByRiskLevel))(
        "risk level %s scales every prior by priorGames / 1000",
        (_, priorGames) => {
            const scale = priorGames / ROLE_PAIR_PRIOR_REFERENCE_GAMES;
            for (const [a, b] of allPairs) {
                expect(getMatchupPriorGames(a, b, priorGames)).toBeCloseTo(
                    MATCHUP_PRIOR_GAMES[rolePairKey(a, b)] * scale,
                    10,
                );
            }
            for (const [a, b] of crossRolePairs) {
                expect(getDuoPriorGames(a, b, priorGames)).toBeCloseTo(
                    DUO_PRIOR_GAMES[rolePairKey(a, b)]! * scale,
                    10,
                );
            }
        },
    );
});

describe("draft matchup contributions", () => {
    test("each matchup row is shrunk by n / (n + K) with its role pair's prior", () => {
        const { dataset, team, enemy } = fixture();
        const priorGames = priorGamesByRiskLevel.medium;
        const result = analyzeMatchups(dataset, team, enemy, priorGames);
        expect(result.matchupResults).toHaveLength(25);
        for (const row of result.matchupResults) {
            const prior =
                MATCHUP_PRIOR_GAMES[rolePairKey(row.roleA, row.roleB)];
            expect(row.rating).toBeCloseTo(
                shrunkRating(matchupWins(row.roleA, row.roleB), prior),
                10,
            );
            // Unshrunk deviation stays visible to the decomposition dialog.
            expect(row.wins).toBeCloseTo(matchupWins(row.roleA, row.roleB), 10);
            expect(row.games).toBe(GAMES);
        }
    });

    test("a lane opponent keeps more of the same deviation than a cross-role opponent", () => {
        const { dataset } = fixture();
        const sameEvidence = (enemyRole: Role) => {
            const data = structuredClone(dataset);
            data.championData["ally-0"].statsByRole[Role.Top].matchup[
                enemyRole
            ][`enemy-${enemyRole}`].wins = 5800;
            data.championData[`enemy-${enemyRole}`].statsByRole[
                enemyRole
            ].matchup[Role.Top]["ally-0"].wins = 4200;
            return analyzeMatchups(
                data,
                new Map([[Role.Top, "ally-0"]]),
                new Map([[enemyRole, `enemy-${enemyRole}`]]),
                1000,
            ).totalRating;
        };
        const lane = sameEvidence(Role.Top);
        const cross = sameEvidence(Role.Support);
        expect(lane).toBeCloseTo(shrunkRating(5800, 530), 10);
        expect(cross).toBeCloseTo(shrunkRating(5800, 4300), 10);
        expect(lane).toBeGreaterThan(cross);
    });

    test("risk level scales the matchup prior", () => {
        const { dataset, team, enemy } = fixture();
        for (const priorGames of Object.values(priorGamesByRiskLevel)) {
            const result = analyzeMatchups(dataset, team, enemy, priorGames);
            for (const row of result.matchupResults) {
                expect(row.rating).toBeCloseTo(
                    shrunkRating(
                        matchupWins(row.roleA, row.roleB),
                        getMatchupPriorGames(row.roleA, row.roleB, priorGames),
                    ),
                    10,
                );
            }
        }
    });

    test("row and champion contributions add up to the draft total", () => {
        const { dataset, team, enemy } = fixture();
        const result = analyzeMatchups(dataset, team, enemy, 1000);
        const rowSum = result.matchupResults.reduce(
            (acc, r) => acc + r.rating,
            0,
        );
        expect(result.totalRating).toBeCloseTo(rowSum, 10);
        expect(sumMatchupRatings(result.matchupResults)).toBeCloseTo(
            rowSum,
            10,
        );
        const direct = result.matchupResults.filter((r) => r.roleA === r.roleB);
        const cross = result.matchupResults.filter((r) => r.roleA !== r.roleB);
        expect(
            sumMatchupRatings(direct) + sumMatchupRatings(cross),
        ).toBeCloseTo(result.totalRating, 10);
        const championTotals = [...team.values()].map((key) =>
            sumMatchupRatings(
                result.matchupResults.filter((r) => r.championKeyA === key),
            ),
        );
        expect(championTotals.reduce((a, b) => a + b, 0)).toBeCloseTo(
            result.totalRating,
            10,
        );
    });

    test("adding a candidate in any role leaves existing rows unchanged", () => {
        const { dataset, enemy } = fixture();
        const partialEnemy = new Map([
            [Role.Top, enemy.get(Role.Top)!],
            [Role.Middle, enemy.get(Role.Middle)!],
        ]);
        const team = new Map<Role, string>([[Role.Middle, "ally-2"]]);
        const before = analyzeMatchups(dataset, team, partialEnemy, 1000);
        for (const role of [Role.Top, Role.Jungle, Role.Bottom]) {
            const withCandidate = new Map(team);
            withCandidate.set(role, `ally-${role}`);
            const after = analyzeMatchups(
                dataset,
                withCandidate,
                partialEnemy,
                1000,
            );
            for (const row of before.matchupResults) {
                const same = after.matchupResults.find(
                    (r) =>
                        r.championKeyA === row.championKeyA &&
                        r.championKeyB === row.championKeyB,
                )!;
                expect(same.rating).toBe(row.rating);
            }
            const candidateRows = after.matchupResults.filter(
                (r) => r.roleA === role,
            );
            expect(after.totalRating).toBeCloseTo(
                before.totalRating + sumMatchupRatings(candidateRows),
                10,
            );
        }
    });

    test("opponent contributions are the exact inverse from either team perspective", () => {
        const { dataset, team, enemy } = fixture();
        const ally = analyzeMatchups(dataset, team, enemy, 1000);
        const opponent = analyzeMatchups(dataset, enemy, team, 1000);
        expect(opponent.totalRating).toBeCloseTo(-ally.totalRating, 10);
        for (const row of ally.matchupResults) {
            const reverse = opponent.matchupResults.find(
                (r) =>
                    r.championKeyA === row.championKeyB &&
                    r.championKeyB === row.championKeyA,
            )!;
            expect(reverse.rating).toBeCloseTo(-row.rating, 10);
        }
    });

    test("empty and missing matchup data produce finite neutral contributions", () => {
        const { dataset, team, enemy } = fixture();
        expect(analyzeMatchups(dataset, team, new Map(), 0)).toEqual({
            matchupResults: [],
            totalRating: 0,
        });
        expect(analyzeMatchups(dataset, new Map(), enemy, 0).totalRating).toBe(
            0,
        );
        expect(sumMatchupRatings([])).toBe(0);
        const missing = analyzeMatchups(
            { ...dataset, championData: {} },
            team,
            enemy,
            1000,
        );
        expect(missing.totalRating).toBe(0);
        expect(missing.matchupResults.every((r) => r.rating === 0)).toBe(true);
    });

    test("suggestions and draft analysis expose the same additive contributions", () => {
        const { dataset, team, enemy } = fixture();
        team.delete(Role.Top);
        const config = {
            minGames: 0,
            ignoreChampionWinrates: true,
            riskLevel: "medium" as const,
        };
        const suggestion = getSuggestions(
            dataset,
            dataset,
            team,
            enemy,
            config,
        ).find((s) => s.championKey === "ally-0" && s.role === Role.Top)!;
        team.set(Role.Top, "ally-0");
        const draft = analyzeDraft(dataset, dataset, team, enemy, config);
        expect(suggestion.draftResult.matchupRating.totalRating).toBeCloseTo(
            draft.matchupRating.totalRating,
            10,
        );
        expect(suggestion.draftResult.allyDuoRating.totalRating).toBeCloseTo(
            draft.allyDuoRating.totalRating,
            10,
        );
        expect(
            sumMatchupRatings(draft.matchupRating.matchupResults),
        ).toBeCloseTo(draft.matchupRating.totalRating, 10);
    });
});

describe("draft duo contributions", () => {
    test("each duo is shrunk by n / (n + K) with its role pair's prior, scaled by risk level", () => {
        const { dataset, team } = fixture();
        for (const priorGames of Object.values(priorGamesByRiskLevel)) {
            const result = analyzeDuos(dataset, team, priorGames);
            expect(result.duoResults).toHaveLength(10);
            let total = 0;
            for (const row of result.duoResults) {
                const expected = shrunkRating(
                    duoWins(row.roleA, row.roleB),
                    getDuoPriorGames(row.roleA, row.roleB, priorGames),
                );
                expect(row.rating).toBeCloseTo(expected, 10);
                total += expected;
            }
            expect(result.totalRating).toBeCloseTo(total, 10);
        }
    });

    test("bot and support synergy keeps more of the same deviation than top and support", () => {
        const { dataset, team } = fixture();
        const result = analyzeDuos(dataset, team, 1000);
        const find = (a: Role, b: Role) =>
            result.duoResults.find((r) => r.roleA === a && r.roleB === b)!;
        const botSup = find(Role.Bottom, Role.Support);
        const topSup = find(Role.Top, Role.Support);
        expect(botSup.rating).toBeCloseTo(
            shrunkRating(duoWins(Role.Bottom, Role.Support), 1700),
            10,
        );
        expect(topSup.rating).toBeCloseTo(
            shrunkRating(duoWins(Role.Top, Role.Support), 23000),
            10,
        );
        // Per game of evidence, the bot lane pair keeps far more signal.
        const deviation = (wins: number) => winrateToRating(wins / GAMES);
        expect(
            botSup.rating / deviation(duoWins(Role.Bottom, Role.Support)),
        ).toBeGreaterThan(
            topSup.rating / deviation(duoWins(Role.Top, Role.Support)),
        );
    });
});
