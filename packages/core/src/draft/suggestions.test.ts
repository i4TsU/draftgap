import { describe, expect, test } from "bun:test";
import { AnalyzeDraftConfig, analyzeDraft } from "./analysis";
import {
    RANK_OFFSETS_FIT_VERSION,
    withRankOffsets,
    type RankOffsets,
} from "./rank-offsets";
import { getMatchupPriorGames } from "./role-pair-priors";
import {
    LANE_MATCHUP_WEIGHT,
    Suggestion,
    getSuggestions,
    isLaneOpponent,
    matchupWeight,
} from "./suggestions";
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
    const suggestions: Pick<
        Suggestion,
        "championKey" | "role" | "draftResult"
    >[] = [];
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
    return suggestions;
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
        test(`${name}: same rows, same numbers to the last bit`, () => {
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
                        const byKey = new Map(
                            actual.map((s) => [
                                `${s.championKey}:${s.role}`,
                                s,
                            ]),
                        );
                        for (const row of expected) {
                            const got = byKey.get(
                                `${row.championKey}:${row.role}`,
                            )!;
                            expect(
                                Object.is(
                                    got.draftResult.totalRating,
                                    row.draftResult.totalRating,
                                ),
                            ).toBe(true);
                            expect(got.draftResult).toEqual(row.draftResult);
                            rows++;
                        }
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

    test("own terms add up to the score, which orders the list", () => {
        for (const riskLevel of RiskLevel) {
            const suggestions = getSuggestions(
                current,
                full,
                team,
                enemy,
                config(riskLevel),
            );
            let previous = Infinity;
            for (const suggestion of suggestions) {
                const own = suggestion.evidence!.own;
                expect(own.total).toBeCloseTo(
                    own.champion + own.lane + own.otherMatchups,
                    9,
                );
                expect(suggestion.score).toBe(own.total);
                expect(suggestion.score).toBeLessThanOrEqual(previous);
                previous = suggestion.score;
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
            expect(dropped.own.lane).toBe(kept.own.lane);
            expect(dropped.own.otherMatchups).toBe(kept.own.otherMatchups);
            expect(dropped.own.total).toBe(
                kept.own.lane + kept.own.otherMatchups,
            );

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

    test("the error is the sum of the matchups' variances, the lane's weighted", () => {
        const suggestion = getSuggestions(
            current,
            full,
            team,
            enemy,
            config("medium", true),
        ).find((s) => s.role === Role.Middle)!;
        const priorGames = priorGamesByRiskLevel.medium;

        let variance = 0;
        for (const row of suggestion.draftResult.matchupRating.matchupResults) {
            if (row.championKeyA !== suggestion.championKey) continue;
            const prior = getMatchupPriorGames(
                Role.Middle,
                row.roleB,
                priorGames,
            );
            const weight = row.roleB === Role.Middle ? LANE_MATCHUP_WEIGHT : 1;
            // Both views of a synthetic pair have the same games.
            variance +=
                weight ** 2 *
                pairTermVariance({
                    games: row.games,
                    maxViewGames: row.games,
                    priorGames: prior,
                    measuredPriorGames: prior,
                    expectedWinrate: 0.5,
                });
        }
        expect(variance).toBeGreaterThan(0);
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

describe("what counts towards a pick", () => {
    const full = syntheticField(47);
    const current = currentPatchOf(full);
    const enemy = new Map<Role, string>(
        ROLES.map((role) => [role, `c${role}1`] as const),
    );
    const scores = (team: Map<Role, string>, role: Role) =>
        new Map(
            getSuggestions(current, full, team, enemy, config())
                .filter((s) => s.role === role)
                .map((s) => [s.championKey, s]),
        );

    test("allies do not move any score, and are shown beside it", () => {
        const alone = scores(new Map(), Role.Top);
        const withAllies = scores(
            new Map([
                [Role.Jungle, "c12"],
                [Role.Support, "c42"],
            ]),
            Role.Top,
        );
        expect(withAllies.size).toBeGreaterThan(1);
        let duos = 0;
        for (const [key, suggestion] of withAllies) {
            expect(suggestion.score).toBe(alone.get(key)!.score);
            const own = suggestion.draftResult.allyDuoRating.duoResults.filter(
                (row) => row.championKeyA === key || row.championKeyB === key,
            );
            expect(own).toHaveLength(2);
            expect(suggestion.evidence!.synergy).toBeCloseTo(
                own[0]!.rating + own[1]!.rating,
                9,
            );
            expect(alone.get(key)!.evidence!.synergy).toBe(0);
            duos += Math.abs(suggestion.evidence!.synergy);
        }
        expect(duos).toBeGreaterThan(0);
    });

    test("the lane opponent counts LANE_MATCHUP_WEIGHT times, the others once", () => {
        expect(LANE_MATCHUP_WEIGHT).toBeGreaterThan(1);
        for (const role of ROLES) {
            for (const suggestion of scores(new Map(), role).values()) {
                let expected = suggestion.evidence!.own.champion;
                for (const row of suggestion.draftResult.matchupRating
                    .matchupResults) {
                    const inLane =
                        role === Role.Bottom || role === Role.Support
                            ? row.roleB === Role.Bottom ||
                              row.roleB === Role.Support
                            : row.roleB === role;
                    expected += (inLane ? LANE_MATCHUP_WEIGHT : 1) * row.rating;
                }
                expect(suggestion.score).toBeCloseTo(expected, 9);
            }
        }
    });

    test("the extra weight of the lane follows how likely the enemy is there", () => {
        const roles = new Map([
            [
                "flex",
                new Map([
                    [Role.Middle, 0.6],
                    [Role.Bottom, 0.3],
                    [Role.Support, 0.1],
                ]),
            ],
        ]);
        const weight = (role: Role, enemyRole: Role, key = "flex") =>
            matchupWeight(role, enemyRole, key, roles);
        const extra = LANE_MATCHUP_WEIGHT - 1;
        expect(weight(Role.Middle, Role.Middle)).toBeCloseTo(1 + 0.6 * extra);
        // Bot or support: in the bot lane either way.
        expect(weight(Role.Support, Role.Bottom)).toBeCloseTo(1 + 0.4 * extra);
        // Another lane's enemy never gets the extra weight.
        expect(weight(Role.Top, Role.Middle)).toBe(1);
        // No probabilities: the role is certain.
        expect(weight(Role.Middle, Role.Middle, "known")).toBe(
            LANE_MATCHUP_WEIGHT,
        );
    });

    test("a guessed lane opponent counts less in the score and its error", () => {
        const guess = new Map([
            [
                "c21",
                new Map([
                    [Role.Middle, 0.5],
                    [Role.Top, 0.5],
                ]),
            ],
        ]);
        const lone = new Map([[Role.Middle, "c21"]]);
        const suggest = (roles?: typeof guess) =>
            new Map(
                getSuggestions(
                    current,
                    full,
                    new Map(),
                    lone,
                    config("medium", true),
                    roles,
                )
                    .filter((s) => s.role === Role.Middle)
                    .map((s) => [s.championKey, s]),
            );
        const certain = suggest();
        const ratio =
            (1 + 0.5 * (LANE_MATCHUP_WEIGHT - 1)) / LANE_MATCHUP_WEIGHT;
        for (const [key, suggestion] of suggest(guess)) {
            const known = certain.get(key)!;
            expect(suggestion.score).toBeCloseTo(known.score * ratio, 9);
            expect(suggestion.evidence!.errorSd).toBeCloseTo(
                known.evidence!.errorSd * ratio,
                9,
            );
            expect(suggestion.draftResult).toEqual(known.draftResult);
        }
    });

    test("only the bot lane has two lane opponents", () => {
        const opponents = (role: Role) =>
            ROLES.filter((enemyRole) => isLaneOpponent(role, enemyRole));
        expect(opponents(Role.Top)).toEqual([Role.Top]);
        expect(opponents(Role.Jungle)).toEqual([Role.Jungle]);
        expect(opponents(Role.Middle)).toEqual([Role.Middle]);
        expect(opponents(Role.Bottom)).toEqual([Role.Bottom, Role.Support]);
        expect(opponents(Role.Support)).toEqual([Role.Bottom, Role.Support]);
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

    // A 60% top laner against a support whose own rate is `partnerRate`. The
    // two pages of the pair hold
    // different games, and the base rates predict a win rate away from 50%.
    // The error does not depend on the wins in the two cells.
    function unevenPair(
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
        own.matchup[Role.Support]["partner"] = {
            championKey: "partner",
            games: ownPageGames,
            wins: ownPageGames * 0.6,
        };
        partner.matchup[Role.Top]["candidate"] = {
            championKey: "candidate",
            games: partnerPageGames,
            wins: partnerPageGames * 0.5,
        };
        return getSuggestions(
            dataset,
            dataset,
            new Map(),
            new Map([[Role.Support, "partner"]]),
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
            const evidence = unevenPair(0.45, own, other);
            expect(evidence.errorSd ** 2).toBeCloseTo(variance, 8);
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
        const laneVariance =
            (LANE_MATCHUP_WEIGHT * 2 * RATING_PER_LOGIT) ** 2 /
            (100 + lanePrior);
        expect(evidence.thinTerm).toEqual({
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
        // variance is (2 * RATING_PER_LOGIT)^2 / (games + prior), times the
        // squared weight for the lane, and the
        // champion term's is the same over its 50,000 games.
        const scale = (2 * RATING_PER_LOGIT) ** 2;
        expect(evidence.errorSd ** 2).toBeCloseTo(
            laneVariance +
                scale /
                    (20_000 +
                        getMatchupPriorGames(Role.Top, Role.Jungle, 1000)) +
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

    test("a duo is never in the error, however few games it has", () => {
        const pairs = { lane: 50_000, cross: 50_000 };
        const evidence = suggest({ ...pairs, duo: 0 });
        expect(evidence.thinTerm).toBeUndefined();
        expect(evidence.errorSd).toBe(
            suggest({ ...pairs, duo: 100_000 }).errorSd,
        );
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
