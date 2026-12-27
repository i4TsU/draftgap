import { describe, expect, test } from "bun:test";
import {
    EXPOSURE_TAIL,
    LANE_OPPONENT_ROLES,
    MAX_COUNTERS_SHOWN,
    MIN_ANSWER_PICK_SHARE,
    MIN_EXPOSURE_DATA_SHARE,
    getCounterExposure,
    getCounterExposures,
    mixtureTailMean,
} from "./exposure";
import { RANK_OFFSETS_FIT_VERSION, withRankOffsets } from "./rank-offsets";
import { getMatchupPriorGames } from "./role-pair-priors";
import {
    Slot,
    SyntheticChampion,
    seeded,
    syntheticDataset,
} from "./testing/synthetic-dataset";
import { normalPdf } from "./tiers";
import { RATING_PER_LOGIT } from "./uncertainty";
import { Role } from "../models/Role";
import { priorGamesByRiskLevel } from "../risk/risk-level";

const LANE_PRIOR = getMatchupPriorGames(
    Role.Top,
    Role.Top,
    priorGamesByRiskLevel.medium,
);

describe("mixtureTailMean", () => {
    test("a single normal: the closed form", () => {
        // Lower-quartile mean of N(m, s): m - s * pdf(z) / 0.25 at the
        // quartile z = -0.6744898.
        const expected = 3 - (7 * normalPdf(-0.6744898)) / 0.25;
        expect(
            mixtureTailMean([{ weight: 2, mean: 3, sd: 7 }], 0.25)!,
        ).toBeCloseTo(expected, 4);
    });

    test("point values: the weighted mean of the lowest quarter", () => {
        const components = [-10, -6, 0, 2, 4, 6, 8, 10].map((mean) => ({
            weight: 1,
            mean,
            sd: 0,
        }));
        // Two of eight equal weights are the lowest quarter.
        expect(mixtureTailMean(components, 0.25)!).toBeCloseTo(-8, 6);
    });

    test("weights are relative, and empty input has no tail", () => {
        const components = [
            { weight: 1, mean: -5, sd: 2 },
            { weight: 3, mean: 4, sd: 3 },
        ];
        expect(
            mixtureTailMean(
                components.map((c) => ({ ...c, weight: c.weight * 250 })),
                0.25,
            )!,
        ).toBeCloseTo(mixtureTailMean(components, 0.25)!, 9);
        expect(mixtureTailMean([], 0.25)).toBeUndefined();
        expect(
            mixtureTailMean([{ weight: 0, mean: 1, sd: 1 }], 0.25),
        ).toBeUndefined();
    });

    test("error in the components pushes the tail down", () => {
        const means = [-4, -1, 0, 1, 4];
        const tail = (sd: number) =>
            mixtureTailMean(
                means.map((mean) => ({ weight: 1, mean, sd })),
                0.25,
            )!;
        expect(tail(5)).toBeLessThan(tail(1));
        expect(tail(1)).toBeLessThan(tail(0));
    });
});

// A top lane with `answers` equally played answers and two candidates, "wide"
// and "thin", that have the same true effect against every answer and differ
// only in how many games their cells hold. The effects have the spread the
// lane prior stands for, and the cells are drawn with sampling noise.
function sameSpreadWorld(seed: number, thinGames: number, answers = 40) {
    const random = seeded(seed);
    const spread = (2 * RATING_PER_LOGIT) / Math.sqrt(LANE_PRIOR);
    const effects = new Map(
        Array.from({ length: answers }, (_, i) => [
            `answer${i}`,
            random.normal() * spread,
        ]),
    );
    const champions: SyntheticChampion[] = [
        { key: "wide", games: { [Role.Top]: 50_000 } },
        { key: "thin", games: { [Role.Top]: 50_000 } },
        ...[...effects.keys()].map((key) => ({
            key,
            games: { [Role.Top]: 50_000 },
        })),
    ];
    const isCandidate = (slot: Slot) =>
        slot.key === "wide" || slot.key === "thin";
    const dataset = syntheticDataset({
        champions,
        pairGames: (a, b, kind) =>
            kind !== "matchup" || !isCandidate(a) || isCandidate(b)
                ? 0
                : a.key === "wide"
                  ? 40_000
                  : thinGames,
        effect: (_, b) => effects.get(b.key)!,
        wins: (games, rate) => random.binomial(games, rate),
    });

    // The true worst quarter: the answers are equally likely.
    const sorted = [...effects.values()].sort((a, b) => a - b);
    const quarter = sorted.slice(0, answers * EXPOSURE_TAIL);
    return {
        dataset,
        truth: quarter.reduce((sum, value) => sum + value, 0) / quarter.length,
    };
}

describe("getCounterExposure", () => {
    test("the same true matchup spread gives about the same exposure at different sample sizes", () => {
        // Enough games for the thin candidate to be reported at all.
        const thinGames = Math.ceil(LANE_PRIOR * 1.5);
        let wide = 0;
        let thin = 0;
        let truth = 0;
        let thinShrunkOnly = 0;
        let wideShrunkOnly = 0;
        const worlds = 30;
        for (let seed = 1; seed <= worlds; seed++) {
            const world = sameSpreadWorld(seed, thinGames);
            const a = getCounterExposure(
                world.dataset,
                "wide",
                Role.Top,
                Role.Top,
                new Set(["thin"]),
            );
            const b = getCounterExposure(
                world.dataset,
                "thin",
                Role.Top,
                Role.Top,
                new Set(["wide"]),
            );
            expect(a.status).toBe("ok");
            expect(b.status).toBe("ok");
            expect(a.answers).toBe(40);
            expect(b.dataShare).toBeCloseTo(0.6, 2);
            expect(a.dataShare).toBeGreaterThan(0.98);
            wide += a.tailMean! / worlds;
            thin += b.tailMean! / worlds;
            truth += world.truth / worlds;

            // What averaging the shrunk estimates alone would have given:
            // the mean of the ten lowest of forty.
            const shrunkOnly = (candidate: string) => {
                const ratings = Array.from({ length: 40 }, (_, i) => {
                    const cell =
                        world.dataset.championData[candidate]!.statsByRole[
                            Role.Top
                        ].matchup[Role.Top][`answer${i}`]!;
                    const shrunk =
                        (cell.wins + LANE_PRIOR / 2) /
                        (cell.games + LANE_PRIOR);
                    return RATING_PER_LOGIT * Math.log(shrunk / (1 - shrunk));
                }).sort((x, y) => x - y);
                return ratings.slice(0, 10).reduce((s, r) => s + r, 0) / 10;
            };
            wideShrunkOnly += shrunkOnly("wide") / worlds;
            thinShrunkOnly += shrunkOnly("thin") / worlds;
        }

        // Both are close to the truth and to each other.
        expect(truth).toBeLessThan(-15);
        expect(Math.abs(wide / truth - 1)).toBeLessThan(0.1);
        expect(Math.abs(thin / truth - 1)).toBeLessThan(0.1);
        expect(Math.abs(thin / wide - 1)).toBeLessThan(0.1);
        // The shrunk estimates alone make the thin candidate look a fifth
        // safer than the wide one, which is what the measure must not do.
        expect(thinShrunkOnly / wideShrunkOnly).toBeLessThan(0.85);
    });

    test("mostly prior: no number, 'not enough data'", () => {
        const world = sameSpreadWorld(3, Math.floor(LANE_PRIOR / 3));
        const exposure = getCounterExposure(
            world.dataset,
            "thin",
            Role.Top,
            Role.Top,
        );
        expect(exposure.dataShare).toBeLessThan(MIN_EXPOSURE_DATA_SHARE);
        expect(exposure.status).toBe("not-enough-data");
        expect(exposure.tailMean).toBeUndefined();
        expect("tailMean" in exposure).toBe(false);
        // The cut-off is on the share of data, not on the candidate's games.
        expect(
            getCounterExposure(world.dataset, "wide", Role.Top, Role.Top)
                .status,
        ).toBe("ok");
    });

    test("the cut-off sits at the stated data share", () => {
        const at = (games: number) =>
            getCounterExposure(
                sameSpreadWorld(5, games).dataset,
                "thin",
                Role.Top,
                Role.Top,
                new Set(["wide"]),
            );
        // games / (games + prior) is a half at games = prior.
        expect(at(LANE_PRIOR).dataShare).toBeCloseTo(0.5, 12);
        expect(at(LANE_PRIOR).status).toBe("ok");
        expect(at(LANE_PRIOR - 20).status).toBe("not-enough-data");
    });

    // Three answers with chosen effects and shares, no sampling noise.
    function smallLane() {
        return syntheticDataset({
            champions: [
                { key: "candidate", games: { [Role.Top]: 100_000 } },
                { key: "hard", games: { [Role.Top]: 200_000 } },
                { key: "even", games: { [Role.Top]: 500_000 } },
                { key: "easy", games: { [Role.Top]: 300_000 } },
                // Under the pick share floor in top.
                { key: "rare", games: { [Role.Top]: 2_000 } },
                { key: "jungler", games: { [Role.Jungle]: 300_000 } },
            ],
            pairGames: (_, __, kind) => (kind === "matchup" ? 1_000_000 : 0),
            effect: (a, b) =>
                a.key !== "candidate"
                    ? 0
                    : ({ hard: -40, even: 0, easy: 30, rare: -200 }[b.key] ??
                      0),
        });
    }

    test("answers are weighted by pick share; rare ones and the candidate itself are left out", () => {
        const exposure = getCounterExposure(
            smallLane(),
            "candidate",
            Role.Top,
            Role.Top,
        );
        expect(2_000 / 1_102_000).toBeLessThan(MIN_ANSWER_PICK_SHARE);
        expect(exposure.answers).toBe(3);
        expect(exposure.dataShare).toBeGreaterThan(0.99);
        // With this many games the estimates are the effects.
        expect(exposure.mean).toBeCloseTo(
            (200 * -40 + 500 * 0 + 300 * 30) / 1000,
            0,
        );
        // "hard" holds 20% of the picks, so the worst quarter is all of it
        // and a twentieth of "even".
        expect(exposure.tailMean!).toBeCloseTo((0.2 * -40) / 0.25, 0);
        expect(exposure.counters).toEqual([
            {
                championKey: "hard",
                rating: expect.closeTo(-40, 0),
                games: 1_000_000,
                pickShare: expect.closeTo(200_000 / 1_102_000, 9),
            },
        ]);
    });

    test("names the lowest answers up to the limit, the worst first", () => {
        // Five answers the candidate loses to and one it beats, with so many
        // games that the estimates are the effects.
        const effects: Record<string, number> = {
            a1: -10,
            a2: -50,
            a3: -30,
            a4: -20,
            a5: -40,
            up: 15,
        };
        const dataset = syntheticDataset({
            champions: [
                { key: "candidate", games: { [Role.Top]: 100_000 } },
                ...Object.keys(effects).map((key) => ({
                    key,
                    games: { [Role.Top]: 100_000 },
                })),
            ],
            pairGames: (_, __, kind) => (kind === "matchup" ? 1_000_000 : 0),
            effect: (a, b) => (a.key === "candidate" ? effects[b.key]! : 0),
        });
        const exposure = getCounterExposure(
            dataset,
            "candidate",
            Role.Top,
            Role.Top,
        );
        expect(exposure.answers).toBe(6);
        expect(MAX_COUNTERS_SHOWN).toBeLessThan(5);
        expect(exposure.counters.map((c) => c.championKey)).toEqual(
            ["a2", "a5", "a3", "a4", "a1"].slice(0, MAX_COUNTERS_SHOWN),
        );
        expect(exposure.counters.map((c) => Math.round(c.rating))).toEqual(
            [-50, -40, -30, -20, -10].slice(0, MAX_COUNTERS_SHOWN),
        );
    });

    test("the error of an answer: the larger page view, at the win rate the base rates predict", () => {
        // A 62% candidate against one answer at 45%. The base rates predict
        // odds of (0.62 / 0.38) / (0.45 / 0.55) for the candidate. The pages
        // hold 6000 and 2000 games of the pair, 4000 averaged; in both the
        // candidate wins 65% on its own page and 68% on the answer's.
        const rating = (winrate: number) =>
            RATING_PER_LOGIT * Math.log(winrate / (1 - winrate));
        const expectedRating = rating(0.62) - rating(0.45);
        const odds = (0.62 / 0.38) * (0.55 / 0.45);
        const p = odds / (1 + odds);
        const kept = 4000 / (4000 + LANE_PRIOR);
        const sd =
            2 *
            RATING_PER_LOGIT *
            Math.sqrt(
                kept ** 2 / (4 * p * (1 - p) * 6000) +
                    (1 - kept) ** 2 / LANE_PRIOR,
            );
        // The lowest quarter of one normal: mean - sd * pdf(z) / 0.25 at the
        // quartile z = -0.6744898.
        const tailOf = (mean: number) =>
            mean - (sd * normalPdf(-0.6744898)) / EXPOSURE_TAIL;

        for (const [ownPageGames, answerPageGames] of [
            [6000, 2000],
            [2000, 6000],
        ] as const) {
            const dataset = syntheticDataset({
                champions: [
                    { key: "candidate", games: { [Role.Top]: 100_000 } },
                    { key: "answer", games: { [Role.Top]: 100_000 } },
                ],
            });
            const own = dataset.championData.candidate!.statsByRole[Role.Top];
            const answer = dataset.championData.answer!.statsByRole[Role.Top];
            own.wins = 62_000;
            answer.wins = 45_000;
            own.matchup[Role.Top]["answer"] = {
                championKey: "answer",
                games: ownPageGames,
                wins: ownPageGames * 0.65,
            };
            answer.matchup[Role.Top]["candidate"] = {
                championKey: "candidate",
                games: answerPageGames,
                wins: answerPageGames * 0.32,
            };
            // The candidate's wins on both pages, halved.
            const wins = (ownPageGames * 0.65 + answerPageGames * 0.68) / 2;
            const mean =
                rating((wins + LANE_PRIOR * p) / (4000 + LANE_PRIOR)) -
                expectedRating;

            const exposure = getCounterExposure(
                dataset,
                "candidate",
                Role.Top,
                Role.Top,
            );
            expect(exposure.answers).toBe(1);
            expect(exposure.dataShare).toBeCloseTo(kept, 12);
            expect(exposure.mean).toBeCloseTo(mean, 9);
            expect(exposure.tailMean!).toBeCloseTo(tailOf(mean), 3);
        }
    });

    test("with rank offsets the data share is taken against the centred prior", () => {
        const games = 1300;
        const dataset = syntheticDataset({
            champions: [
                { key: "candidate", games: { [Role.Support]: 100_000 } },
                { key: "answer", games: { [Role.Support]: 100_000 } },
            ],
            pairGames: () => games,
        });
        const centred = withRankOffsets(dataset, {
            version: dataset.version,
            date: dataset.date,
            fit: RANK_OFFSETS_FIT_VERSION,
            byChampion: {},
        });
        for (const [data, isCentred, status] of [
            [dataset, false, "ok"],
            [centred, true, "not-enough-data"],
        ] as const) {
            const prior = getMatchupPriorGames(
                Role.Support,
                Role.Support,
                priorGamesByRiskLevel.medium,
                isCentred,
            );
            const exposure = getCounterExposure(
                data,
                "candidate",
                Role.Support,
                Role.Support,
            );
            expect(exposure.dataShare).toBeCloseTo(games / (games + prior), 12);
            expect(exposure.status).toBe(status);
        }
    });

    test("unavailable champions are left out and the rest reweighted", () => {
        const exposure = getCounterExposure(
            smallLane(),
            "candidate",
            Role.Top,
            Role.Top,
            new Set(["hard"]),
        );
        expect(exposure.answers).toBe(2);
        expect(exposure.mean).toBeCloseTo((500 * 0 + 300 * 30) / 800, 0);
        // Without its one bad matchup the worst quarter is "even".
        expect(exposure.tailMean!).toBeCloseTo(0, 0);
        expect(exposure.counters).toEqual([]);
    });
});

describe("getCounterExposures", () => {
    const world = sameSpreadWorld(9, 5_000, 12);

    test("covers the lane roles the enemy has not filled", () => {
        expect(LANE_OPPONENT_ROLES[Role.Bottom]).toEqual([
            Role.Bottom,
            Role.Support,
        ]);
        expect(LANE_OPPONENT_ROLES[Role.Support]).toEqual([
            Role.Support,
            Role.Bottom,
        ]);
        for (const role of [Role.Top, Role.Jungle, Role.Middle]) {
            expect(LANE_OPPONENT_ROLES[role]).toEqual([role]);
        }

        const open = getCounterExposures(
            world.dataset,
            "wide",
            Role.Bottom,
            new Map([[Role.Top, "answer0"]]),
        );
        expect(open.map((exposure) => exposure.enemyRole)).toEqual([
            Role.Bottom,
            Role.Support,
        ]);

        const half = getCounterExposures(
            world.dataset,
            "wide",
            Role.Bottom,
            new Map([[Role.Bottom, "answer0"]]),
        );
        expect(half.map((exposure) => exposure.enemyRole)).toEqual([
            Role.Support,
        ]);
    });

    test("nothing when the lane opponent is already picked", () => {
        expect(
            getCounterExposures(
                world.dataset,
                "wide",
                Role.Top,
                new Map([[Role.Top, "answer0"]]),
            ),
        ).toEqual([]);
    });

    test("picked enemies and unavailable champions are not answers", () => {
        const all = getCounterExposures(
            world.dataset,
            "wide",
            Role.Top,
            new Map(),
        )[0]!;
        const fewer = getCounterExposures(
            world.dataset,
            "wide",
            Role.Top,
            new Map([[Role.Jungle, "answer1"]]),
            new Set(["answer2", "thin"]),
        )[0]!;
        // "thin" is an answer too when nothing excludes it.
        expect(all.answers).toBe(13);
        expect(fewer.answers).toBe(10);
    });
});
