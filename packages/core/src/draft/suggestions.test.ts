import { describe, expect, test } from "bun:test";
import { AnalyzeDraftConfig, analyzeDraft } from "./analysis";
import {
    RANK_OFFSETS_FIT_VERSION,
    withRankOffsets,
    type RankOffsets,
} from "./rank-offsets";
import { getDuoPriorGames, getMatchupPriorGames } from "./role-pair-priors";
import { Suggestion, getSuggestions } from "./suggestions";
import {
    currentPatchOf,
    seeded,
    syntheticDataset,
    syntheticField,
} from "./testing/synthetic-dataset";
import {
    RATING_PER_LOGIT,
    championTermVariance,
    pairTermVariance,
} from "./uncertainty";
import { getStats } from "./utils";
import { Dataset } from "../models/dataset/Dataset";
import { Role, ROLES } from "../models/Role";
import { RiskLevel, priorGamesByRiskLevel } from "../risk/risk-level";

const config = (
    riskLevel: RiskLevel = "medium",
    ignoreChampionWinrates = false,
): AnalyzeDraftConfig => ({ riskLevel, ignoreChampionWinrates, minGames: 0 });

// The way suggestions were computed before candidates were scored by their
// own terms: one whole-draft analysis per candidate.
function suggestionsByWholeDraft(
    dataset: Dataset,
    fullDataset: Dataset,
    team: Map<Role, string>,
    enemy: Map<Role, string>,
    analyzeConfig: AnalyzeDraftConfig,
) {
    const remainingRoles = ROLES.filter((role) => !team.has(role));
    const taken = new Set([...team.values(), ...enemy.values()]);
    const suggestions: Suggestion[] = [];
    for (const championKey of Object.keys(dataset.championData)) {
        if (taken.has(championKey)) continue;
        for (const role of remainingRoles) {
            if (
                (getStats(fullDataset, championKey, role).games / 30) * 7 <
                analyzeConfig.minGames
            )
                continue;
            team.set(role, championKey);
            const draftResult = analyzeDraft(
                dataset,
                fullDataset,
                team,
                enemy,
                analyzeConfig,
            );
            team.delete(role);
            suggestions.push({ championKey, role, draftResult });
        }
    }
    return suggestions.sort(
        (a, b) => b.draftResult.winrate - a.draftResult.winrate,
    );
}

function seededOffsets(dataset: Dataset, seed: number) {
    const random = seeded(seed);
    const byChampion: RankOffsets["byChampion"] = {};
    for (const championKey of Object.keys(dataset.championData)) {
        byChampion[championKey] = ROLES.map(() => random.normal() * 5);
    }
    return {
        version: dataset.version,
        date: dataset.date,
        fit: RANK_OFFSETS_FIT_VERSION,
        byChampion,
    } satisfies RankOffsets;
}

// Draft states from blind pick to last pick, picked from the field in order.
function states() {
    const pick = (roles: Role[], index: number) =>
        new Map(roles.map((role) => [role, `c${role}${index}`] as const));
    return [
        { team: pick([], 0), enemy: pick([], 1) },
        { team: pick([], 0), enemy: pick([Role.Middle], 1) },
        {
            team: pick([Role.Support], 0),
            enemy: pick([Role.Top, Role.Bottom], 1),
        },
        // Allies given out of role order, as a role swap leaves them.
        {
            team: pick([Role.Bottom, Role.Top, Role.Jungle], 0),
            enemy: pick([Role.Support, Role.Jungle, Role.Middle], 1),
        },
        {
            team: pick([Role.Support, Role.Top, Role.Middle, Role.Jungle], 2),
            enemy: pick([...ROLES].reverse(), 3),
        },
        {
            team: pick(
                [Role.Jungle, Role.Middle, Role.Bottom, Role.Support],
                4,
            ),
            enemy: pick([Role.Top, Role.Jungle, Role.Middle, Role.Bottom], 5),
        },
    ];
}

describe("getSuggestions against one whole-draft analysis per candidate", () => {
    const full = syntheticField(11);
    const current = currentPatchOf(full);
    const centred = withRankOffsets(full, seededOffsets(full, 5));

    for (const [name, fullDataset] of [
        ["without rank offsets", full],
        ["with rank offsets", centred],
    ] as const) {
        test(`${name}: same rows, same order, same numbers to the last bit`, () => {
            expect(fullDataset.rankOffsets !== undefined).toBe(
                name === "with rank offsets",
            );
            let rows = 0;
            for (const riskLevel of RiskLevel) {
                for (const ignore of [false, true]) {
                    for (const { team, enemy } of states()) {
                        const analyzeConfig = config(riskLevel, ignore);
                        const expected = suggestionsByWholeDraft(
                            current,
                            fullDataset,
                            new Map(team),
                            enemy,
                            analyzeConfig,
                        );
                        const actual = getSuggestions(
                            current,
                            fullDataset,
                            team,
                            enemy,
                            analyzeConfig,
                        );

                        expect(actual).toHaveLength(expected.length);
                        expected.forEach((row, i) => {
                            const got = actual[i]!;
                            expect(got.championKey).toBe(row.championKey);
                            expect(got.role).toBe(row.role);
                            expect(
                                Object.is(
                                    got.draftResult.totalRating,
                                    row.draftResult.totalRating,
                                ),
                            ).toBe(true);
                            expect(got.draftResult).toEqual(row.draftResult);
                            rows++;
                        });
                    }
                }
            }
            expect(rows).toBeGreaterThan(3000);
        });
    }

    test("the team is not touched", () => {
        const { team, enemy } = states()[3]!;
        const before = [...team.entries()];
        getSuggestions(current, full, team, enemy, config());
        expect([...team.entries()]).toEqual(before);
    });
});

describe("suggestion evidence", () => {
    const full = syntheticField(23);
    const current = currentPatchOf(full);
    const { team, enemy } = states()[3]!;

    test("own terms add up, and differ between rows exactly as the draft totals do", () => {
        for (const riskLevel of RiskLevel) {
            const suggestions = getSuggestions(
                current,
                full,
                team,
                enemy,
                config(riskLevel),
            );
            const first = suggestions[0]!;
            for (const suggestion of suggestions) {
                const own = suggestion.evidence!.own;
                expect(own.total).toBeCloseTo(
                    own.champion + own.duo + own.matchup,
                    9,
                );
                expect(own.total - first.evidence!.own.total).toBeCloseTo(
                    suggestion.draftResult.totalRating -
                        first.draftResult.totalRating,
                    9,
                );
            }
        }
    });

    test("measured terms and the error do not move with the risk level; own terms do", () => {
        const byRisk = RiskLevel.map((riskLevel) =>
            getSuggestions(current, full, team, enemy, config(riskLevel)),
        );
        const key = (s: Suggestion) => `${s.championKey}:${s.role}`;
        const medium = new Map(
            byRisk[RiskLevel.indexOf("medium")]!.map((s) => [key(s), s]),
        );
        let moved = 0;
        for (const suggestions of byRisk) {
            for (const suggestion of suggestions) {
                const reference = medium.get(key(suggestion))!.evidence!;
                const evidence = suggestion.evidence!;
                expect(evidence.measured).toEqual(reference.measured);
                expect(evidence.errorSd).toBe(reference.errorSd);
                expect(evidence.thinTerm).toEqual(reference.thinTerm);
                if (Math.abs(evidence.own.total - reference.own.total) > 0.01)
                    moved++;
            }
        }
        expect(moved).toBeGreaterThan(0);
        // At medium the shown estimate is the measured one.
        for (const suggestion of medium.values()) {
            expect(suggestion.evidence!.own).toEqual(
                suggestion.evidence!.measured,
            );
        }
    });

    test("ignoring champion win rates drops the champion term from estimate and error", () => {
        const withChampion = getSuggestions(
            current,
            full,
            team,
            enemy,
            config("medium", false),
        );
        const without = new Map(
            getSuggestions(
                current,
                full,
                team,
                enemy,
                config("medium", true),
            ).map((s) => [`${s.championKey}:${s.role}`, s.evidence!]),
        );
        for (const suggestion of withChampion) {
            const kept = suggestion.evidence!;
            const dropped = without.get(
                `${suggestion.championKey}:${suggestion.role}`,
            )!;
            expect(dropped.own.champion).toBe(0);
            expect(dropped.measured.champion).toBe(0);
            expect(dropped.own.duo).toBe(kept.own.duo);
            expect(dropped.own.matchup).toBe(kept.own.matchup);
            expect(dropped.own.total).toBe(kept.own.duo + kept.own.matchup);

            const championVariance = championTermVariance({
                currentGames: getStats(
                    current,
                    suggestion.championKey,
                    suggestion.role,
                ).games,
                fullGames: kept.games,
                priorGames: priorGamesByRiskLevel.medium,
            });
            expect(championVariance).toBeGreaterThan(0);
            expect(kept.errorSd ** 2 - dropped.errorSd ** 2).toBeCloseTo(
                championVariance,
                8,
            );
        }
    });

    test("the error is the sum of the terms' variances, allies included", () => {
        const suggestion = getSuggestions(
            current,
            full,
            team,
            enemy,
            config("medium", true),
        ).find((s) => s.role === Role.Middle)!;
        const priorGames = priorGamesByRiskLevel.medium;

        let variance = 0;
        for (const row of suggestion.draftResult.allyDuoRating.duoResults) {
            if (
                row.championKeyA !== suggestion.championKey &&
                row.championKeyB !== suggestion.championKey
            )
                continue;
            const otherRole = row.roleA === Role.Middle ? row.roleB : row.roleA;
            const prior = getDuoPriorGames(Role.Middle, otherRole, priorGames);
            // Both views of a synthetic pair have the same games.
            variance += pairTermVariance({
                games: row.games,
                maxViewGames: row.games,
                priorGames: prior,
                measuredPriorGames: prior,
                expectedWinrate: 0.5,
            });
        }
        expect(variance).toBeGreaterThan(0);
        const duoVariance = variance;
        for (const row of suggestion.draftResult.matchupRating.matchupResults) {
            if (row.championKeyA !== suggestion.championKey) continue;
            const prior = getMatchupPriorGames(
                Role.Middle,
                row.roleB,
                priorGames,
            );
            variance += pairTermVariance({
                games: row.games,
                maxViewGames: row.games,
                priorGames: prior,
                measuredPriorGames: prior,
                expectedWinrate: 0.5,
            });
        }
        expect(variance).toBeGreaterThan(duoVariance);
        // The expected win rates are not exactly 50%, which moves the
        // sampling part by a few percent.
        expect(suggestion.evidence!.errorSd ** 2 / variance).toBeGreaterThan(
            0.97,
        );
        expect(suggestion.evidence!.errorSd ** 2 / variance).toBeLessThan(1.03);
    });

    test("role share and pick share", () => {
        const dataset = syntheticDataset({
            champions: [
                {
                    key: "main",
                    games: { [Role.Top]: 9000, [Role.Jungle]: 1000 },
                },
                { key: "other", games: { [Role.Jungle]: 3000 } },
            ],
        });
        const suggestions = getSuggestions(
            dataset,
            dataset,
            new Map(),
            new Map(),
            config(),
        );
        const find = (championKey: string, role: Role) =>
            suggestions.find(
                (s) => s.championKey === championKey && s.role === role,
            )!.evidence!;

        expect(find("main", Role.Top).roleShare).toBeCloseTo(0.9, 12);
        expect(find("main", Role.Top).pickShare).toBe(1);
        expect(find("main", Role.Top).games).toBe(9000);
        expect(find("main", Role.Jungle).roleShare).toBeCloseTo(0.1, 12);
        expect(find("main", Role.Jungle).pickShare).toBeCloseTo(0.25, 12);
        expect(find("other", Role.Jungle).roleShare).toBe(1);
        // A role nobody plays: no games, no shares.
        expect(find("other", Role.Middle).roleShare).toBe(0);
        expect(find("other", Role.Middle).pickShare).toBe(0);
    });

    test("both shares are of the 30-day games, and role share counts the roles the team has filled", () => {
        const full = syntheticDataset({
            champions: [
                {
                    key: "main",
                    games: { [Role.Top]: 9000, [Role.Jungle]: 1000 },
                },
                { key: "other", games: { [Role.Jungle]: 3000 } },
                { key: "ally", games: { [Role.Top]: 5000 } },
            ],
        });
        // The current patch splits its games differently.
        const current = syntheticDataset({
            champions: [
                {
                    key: "main",
                    games: { [Role.Top]: 2000, [Role.Jungle]: 800 },
                },
                { key: "other", games: { [Role.Jungle]: 200 } },
                { key: "ally", games: { [Role.Top]: 1000 } },
            ],
        });
        // Top, the role "main" is mostly played in, is taken by an ally.
        const suggestions = getSuggestions(
            current,
            full,
            new Map([[Role.Top, "ally"]]),
            new Map(),
            config(),
        );
        const find = (championKey: string, role: Role) =>
            suggestions.find(
                (s) => s.championKey === championKey && s.role === role,
            )!.evidence!;

        expect(suggestions.some((s) => s.role === Role.Top)).toBe(false);
        expect(find("main", Role.Jungle).games).toBe(1000);
        expect(find("main", Role.Jungle).roleShare).toBeCloseTo(0.1, 12);
        expect(find("main", Role.Jungle).pickShare).toBeCloseTo(0.25, 12);
        expect(find("other", Role.Jungle).roleShare).toBe(1);
        expect(find("other", Role.Jungle).pickShare).toBeCloseTo(0.75, 12);
    });
});

describe("the minimum-games filter", () => {
    // The setting is games per week; the dataset holds 30 days, so 1000 a
    // week is 4285.7 games there.
    const full = syntheticDataset({
        champions: [
            { key: "under", games: { [Role.Top]: 4285 } },
            { key: "over", games: { [Role.Top]: 4286, [Role.Jungle]: 1500 } },
            {
                key: "plenty",
                games: { [Role.Top]: 60_000, [Role.Jungle]: 30_000 },
            },
        ],
    });
    // The current patch has a third of the games; the filter does not read
    // it.
    const current = syntheticDataset({
        champions: [
            { key: "under", games: { [Role.Top]: 1400 } },
            { key: "over", games: { [Role.Top]: 1400, [Role.Jungle]: 500 } },
            {
                key: "plenty",
                games: { [Role.Top]: 20_000, [Role.Jungle]: 10_000 },
            },
        ],
    });
    const listed = (minGames: number) =>
        getSuggestions(current, full, new Map(), new Map(), {
            ...config(),
            minGames,
        })
            .map((s) => `${s.championKey}:${s.role}`)
            .sort();

    test("keeps a champion-role with that many 30-day games a week, role by role", () => {
        expect(listed(1000)).toEqual(
            [
                `over:${Role.Top}`,
                `plenty:${Role.Jungle}`,
                `plenty:${Role.Top}`,
            ].sort(),
        );
        // 1500 games in 30 days are 350 a week.
        expect(listed(350)).toContain(`over:${Role.Jungle}`);
        expect(listed(351)).not.toContain(`over:${Role.Jungle}`);
    });

    test("at zero every champion is listed in every open role", () => {
        expect(listed(0)).toHaveLength(15);
    });
});

describe("what the error of a pair is built from", () => {
    // One candidate (and a filler, so that the role has a list) against one
    // enemy support, no champion term.
    function versusSupport(ownPageGames: number, enemyPageGames: number) {
        const dataset = syntheticDataset({
            champions: [
                { key: "candidate", games: { [Role.Top]: 50_000 } },
                { key: "filler", games: { [Role.Top]: 50_000 } },
                { key: "support", games: { [Role.Support]: 50_000 } },
            ],
            pairGames: (_, __, kind) => (kind === "matchup" ? 1000 : 0),
        });
        const setCell = (
            page: string,
            role: Role,
            otherRole: Role,
            other: string,
            games: number,
        ) => {
            dataset.championData[page]!.statsByRole[role].matchup[otherRole][
                other
            ] = { championKey: other, games, wins: games / 2 };
        };
        setCell("candidate", Role.Top, Role.Support, "support", ownPageGames);
        setCell("support", Role.Support, Role.Top, "candidate", enemyPageGames);
        return dataset;
    }
    const evidenceOf = (dataset: Dataset) =>
        getSuggestions(
            dataset,
            dataset,
            new Map(),
            new Map([[Role.Support, "support"]]),
            config("medium", true),
        ).find((s) => s.championKey === "candidate" && s.role === Role.Top)!
            .evidence!;

    test("the larger page view carries the sampling part, whichever page it is", () => {
        const prior = getMatchupPriorGames(Role.Top, Role.Support, 1000);
        // Averaged games 2000, larger view 3000, every expectation 50%.
        const kept = 2000 / (2000 + prior);
        const variance =
            (2 * RATING_PER_LOGIT) ** 2 *
            (kept ** 2 / 3000 + (1 - kept) ** 2 / prior);
        for (const [own, other] of [
            [3000, 1000],
            [1000, 3000],
        ] as const) {
            const evidence = evidenceOf(versusSupport(own, other));
            expect(evidence.errorSd ** 2).toBeCloseTo(variance, 8);
            expect(evidence.thinTerm!.games).toBe(2000);
        }
    });

    test("with rank offsets the prior is the one measured on centred views", () => {
        const dataset = versusSupport(2000, 2000);
        const centred = withRankOffsets(dataset, {
            version: dataset.version,
            date: dataset.date,
            fit: RANK_OFFSETS_FIT_VERSION,
            byChampion: {},
        });
        const stored = getMatchupPriorGames(Role.Top, Role.Support, 1000);
        const measured = getMatchupPriorGames(
            Role.Top,
            Role.Support,
            1000,
            true,
        );
        expect(measured).not.toBe(stored);
        for (const [data, prior] of [
            [dataset, stored],
            [centred, measured],
        ] as const) {
            const evidence = evidenceOf(data);
            expect(evidence.thinTerm!.priorGames).toBe(prior);
            expect(evidence.errorSd ** 2).toBeCloseTo(
                (2 * RATING_PER_LOGIT) ** 2 / (2000 + prior),
                8,
            );
        }
    });

    // A 60% top laner with a support whose own rate is `partnerRate`: its
    // ally (duo) or its enemy (matchup). The two pages of the pair hold
    // different games, and the base rates predict a win rate away from 50%.
    // The error does not depend on the wins in the two cells.
    function unevenPair(
        kind: "duo" | "matchup",
        partnerRate: number,
        ownPageGames: number,
        partnerPageGames: number,
    ) {
        const dataset = syntheticDataset({
            champions: [
                { key: "candidate", games: { [Role.Top]: 50_000 } },
                { key: "filler", games: { [Role.Top]: 50_000 } },
                { key: "partner", games: { [Role.Support]: 50_000 } },
            ],
        });
        const own = dataset.championData.candidate!.statsByRole[Role.Top];
        const partner = dataset.championData.partner!.statsByRole[Role.Support];
        own.wins = 50_000 * 0.6;
        partner.wins = 50_000 * partnerRate;
        const table = kind === "duo" ? "synergy" : "matchup";
        own[table][Role.Support]["partner"] = {
            championKey: "partner",
            games: ownPageGames,
            wins: ownPageGames * 0.6,
        };
        partner[table][Role.Top]["candidate"] = {
            championKey: "candidate",
            games: partnerPageGames,
            wins: partnerPageGames * 0.5,
        };
        const others = new Map([[Role.Support, "partner"]]);
        return getSuggestions(
            dataset,
            dataset,
            kind === "duo" ? others : new Map(),
            kind === "duo" ? new Map() : others,
            config("medium", true),
        ).find((s) => s.championKey === "candidate" && s.role === Role.Top)!
            .evidence!;
    }

    test("a matchup's sampling part is taken at the win rate the base rates predict", () => {
        const prior = getMatchupPriorGames(Role.Top, Role.Support, 1000);
        // 60% against 45%: odds (0.6 / 0.4) / (0.45 / 0.55) = 11 / 6.
        const p = 11 / 17;
        // Averaged games 2000, larger view 3000.
        const kept = 2000 / (2000 + prior);
        const variance =
            (2 * RATING_PER_LOGIT) ** 2 *
            (kept ** 2 / (4 * p * (1 - p) * 3000) + (1 - kept) ** 2 / prior);
        for (const [own, other] of [
            [3000, 1000],
            [1000, 3000],
        ] as const) {
            const evidence = unevenPair("matchup", 0.45, own, other);
            expect(evidence.errorSd ** 2).toBeCloseTo(variance, 8);
        }
    });

    test("a duo's error is built the same way: the larger page view, the predicted win rate", () => {
        const prior = getDuoPriorGames(Role.Top, Role.Support, 1000);
        // 60% with 52%: odds (0.6 / 0.4) * (0.52 / 0.48) = 13 / 8.
        const p = 13 / 21;
        // Averaged games 3000, larger view 5000.
        const kept = 3000 / (3000 + prior);
        const variance =
            (2 * RATING_PER_LOGIT) ** 2 *
            (kept ** 2 / (4 * p * (1 - p) * 5000) + (1 - kept) ** 2 / prior);
        for (const [own, other] of [
            [5000, 1000],
            [1000, 5000],
        ] as const) {
            const evidence = unevenPair("duo", 0.52, own, other);
            expect(evidence.errorSd ** 2).toBeCloseTo(variance, 8);
            expect(evidence.thinTerm).toMatchObject({
                kind: "duo",
                championKey: "partner",
                games: 3000,
                priorGames: prior,
            });
        }
    });
});

describe("thin term", () => {
    // One candidate, one ally and two enemies with chosen pair games.
    function suggest(
        pairGames: { lane: number; cross: number; duo: number },
        enemies: Role[] = [Role.Top, Role.Jungle],
        allies: Role[] = [Role.Support],
    ) {
        const dataset = syntheticDataset({
            champions: [
                { key: "candidate", games: { [Role.Top]: 50_000 } },
                { key: "filler", games: { [Role.Top]: 50_000 } },
                { key: "laner", games: { [Role.Top]: 50_000 } },
                { key: "jungler", games: { [Role.Jungle]: 50_000 } },
                { key: "support", games: { [Role.Support]: 50_000 } },
            ],
            pairGames: (a, b, kind) =>
                kind === "duo"
                    ? pairGames.duo
                    : a.role === b.role
                      ? pairGames.lane
                      : pairGames.cross,
        });
        const enemy = new Map(
            enemies.map((role) => [
                role,
                role === Role.Top ? "laner" : "jungler",
            ]),
        );
        const team = new Map(allies.map((role) => [role, "support"]));
        return getSuggestions(dataset, dataset, team, enemy, config()).find(
            (s) => s.championKey === "candidate" && s.role === Role.Top,
        )!.evidence!;
    }
    const lanePrior = getMatchupPriorGames(
        Role.Top,
        Role.Top,
        priorGamesByRiskLevel.medium,
    );

    test("names the pair the error mostly comes from when it has fewer games than its prior", () => {
        const evidence = suggest({ lane: 100, cross: 20_000, duo: 100_000 });
        const laneVariance = (2 * RATING_PER_LOGIT) ** 2 / (100 + lanePrior);
        expect(evidence.thinTerm).toEqual({
            kind: "matchup",
            championKey: "laner",
            role: Role.Top,
            games: 100,
            priorGames: lanePrior,
            errorShare: expect.closeTo(
                laneVariance / evidence.errorSd ** 2,
                12,
            ),
        });
        // Its share of the error: every expectation is 50%, so each term's
        // variance is (2 * RATING_PER_LOGIT)^2 / (games + prior), and the
        // champion term's is the same over its 50,000 games.
        const scale = (2 * RATING_PER_LOGIT) ** 2;
        expect(evidence.errorSd ** 2).toBeCloseTo(
            laneVariance +
                scale /
                    (20_000 +
                        getMatchupPriorGames(Role.Top, Role.Jungle, 1000)) +
                scale /
                    (100_000 + getDuoPriorGames(Role.Top, Role.Support, 1000)) +
                scale / 50_000,
            8,
        );
        expect(evidence.thinTerm!.errorShare).toBeGreaterThan(0.9);
    });

    test("is absent when that pair has at least its prior in games", () => {
        // The lane matchup still has the largest error: its prior is the
        // widest. It is well sampled, so there is nothing to report.
        const evidence = suggest({
            lane: lanePrior,
            cross: 200_000,
            duo: 2_000_000,
        });
        expect(evidence.thinTerm).toBeUndefined();
        expect(
            suggest({ lane: lanePrior - 1, cross: 200_000, duo: 2_000_000 })
                .thinTerm?.championKey,
        ).toBe("laner");
    });

    test("a thin duo can be the one", () => {
        const evidence = suggest({ lane: 50_000, cross: 50_000, duo: 0 });
        expect(evidence.thinTerm?.kind).toBe("duo");
        expect(evidence.thinTerm?.championKey).toBe("support");
        expect(evidence.thinTerm?.role).toBe(Role.Support);
        expect(evidence.thinTerm?.games).toBe(0);
    });

    test("is never the champion term: absent at blind pick", () => {
        const evidence = suggest({ lane: 0, cross: 0, duo: 0 }, [], []);
        expect(evidence.errorSd).toBeGreaterThan(0);
        expect(evidence.thinTerm).toBeUndefined();
    });

    test("at blind pick the error is the champion term's", () => {
        const evidence = suggest({ lane: 0, cross: 0, duo: 0 }, [], []);
        // Same dataset for both windows: no rest of the window, so the
        // estimate is the observed rate of 50,000 games.
        expect(evidence.errorSd).toBeCloseTo(
            (4 * RATING_PER_LOGIT * 0.5) / Math.sqrt(50_000),
            10,
        );
    });
});
