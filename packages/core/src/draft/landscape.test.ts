import { describe, expect, test } from "bun:test";
import { DraftResult } from "./analysis";
import {
    CLEAR_PROBABILITY,
    CONTENDER_PROBABILITY,
    LEAN_PROBABILITY,
    MAX_CONTENDERS_SHOWN,
    MIN_LEADER_ROLE_SHARE,
    describeSuggestions,
    suggestionKey,
    verdictForProbability,
} from "./landscape";
import { Suggestion, getSuggestions } from "./suggestions";
import { currentPatchOf, syntheticField } from "./testing/synthetic-dataset";
import { normalCdf, probabilityBest } from "./tiers";
import { Role, ROLES } from "../models/Role";
import { ratingToWinrate } from "../rating/ratings";

// A suggestion with chosen numbers. `shown` is the candidate's total at the
// configured risk level when it differs from the measured one.
function candidate(
    championKey: string,
    role: Role,
    total: number,
    errorSd: number,
    extra: {
        shown?: number;
        roleShare?: number;
        terms?: [number, number, number];
    } = {},
): Suggestion {
    const [champion, duo, matchup] = extra.terms ?? [total, 0, 0];
    const measured = { champion, duo, matchup, total };
    const shown = extra.shown ?? total;
    return {
        championKey,
        role,
        draftResult: {
            totalRating: shown,
            winrate: ratingToWinrate(shown),
        } as DraftResult,
        evidence: {
            own:
                extra.shown === undefined
                    ? measured
                    : { champion: shown, duo: 0, matchup: 0, total: shown },
            measured,
            errorSd,
            games: 10_000,
            roleShare: extra.roleShare ?? 1,
            pickShare: 0.05,
        },
    };
}

const top = (list: Suggestion[]) =>
    describeSuggestions(list).byRole.get(Role.Top)!;

describe("verdict", () => {
    test("follows the leader's probability of being best", () => {
        expect(verdictForProbability(1)).toBe("clear");
        expect(verdictForProbability(CLEAR_PROBABILITY)).toBe("clear");
        expect(verdictForProbability(CLEAR_PROBABILITY - 1e-9)).toBe("lean");
        expect(verdictForProbability(LEAN_PROBABILITY)).toBe("lean");
        expect(verdictForProbability(LEAN_PROBABILITY - 1e-9)).toBe("toss-up");
        expect(verdictForProbability(0)).toBe("toss-up");
        expect(CLEAR_PROBABILITY).toBeGreaterThan(LEAN_PROBABILITY);
    });

    test("clear, lean and toss-up lists", () => {
        const clear = top([
            candidate("a", Role.Top, 30, 3),
            candidate("b", Role.Top, 5, 3),
            candidate("c", Role.Top, 0, 3),
        ]);
        expect(clear.verdict).toBe("clear");
        expect(clear.leader).toEqual({
            championKey: "a",
            role: Role.Top,
            pBest: expect.closeTo(1, 6),
        });
        expect(clear.contenders.map((c) => c.championKey)).toEqual(["a"]);
        expect(clear.effectiveContenders).toBeCloseTo(1, 3);

        // Two candidates one sd of the difference apart: 0.5 at equality,
        // so a small lead is a lean.
        const lean = top([
            candidate("a", Role.Top, 1, 5),
            candidate("b", Role.Top, 0, 5),
        ]);
        expect(lean.leader.pBest).toBeCloseTo(normalCdf(1 / Math.hypot(5, 5)));
        expect(lean.verdict).toBe("lean");

        const tossUp = top(
            ["a", "b", "c", "d", "e", "f"].map((key, i) =>
                candidate(key, Role.Top, -i * 0.1, 8),
            ),
        );
        expect(tossUp.verdict).toBe("toss-up");
        expect(tossUp.leader.championKey).toBe("a");
        expect(tossUp.effectiveContenders).toBeGreaterThan(5);
    });

    test("is about the highest estimate, even when another candidate is more likely the best", () => {
        // "wild" has a lower estimate and so much error that it is the most
        // likely best; "steady" shares its chance with two near-equals. The
        // verdict stays with the named leader.
        const numbers: [string, number, number][] = [
            ["steady", 1, 1],
            ["near1", 0.9, 1],
            ["near2", 0.8, 1],
            ["wild", 0, 30],
        ];
        const landscape = top(
            numbers.map(([key, total, sd]) =>
                candidate(key, Role.Top, total, sd),
            ),
        );
        const pBest = probabilityBest(
            numbers.map(([, total]) => total),
            numbers.map(([, , sd]) => sd),
        );
        expect(pBest[3]!).toBeGreaterThan(pBest[0]!);
        expect(landscape.leader.championKey).toBe("steady");
        expect(landscape.leader.pBest).toBeCloseTo(pBest[0]!, 12);
        expect(landscape.verdict).toBe("toss-up");
        // The more likely best is among the contenders.
        expect(landscape.contenders.map((c) => c.championKey)).toContain(
            "wild",
        );
    });

    test("a leader played mostly in another role is never clear", () => {
        const list = (roleShare: number) => [
            candidate("a", Role.Top, 30, 3, { roleShare }),
            candidate("b", Role.Top, 5, 3),
        ];
        const offRole = top(list(MIN_LEADER_ROLE_SHARE - 0.01));
        expect(offRole.leader.pBest).toBeGreaterThan(CLEAR_PROBABILITY);
        expect(offRole.verdict).toBe("lean");
        expect(offRole.verdictCappedBy).toBe("role-share");

        const mainRole = top(list(MIN_LEADER_ROLE_SHARE));
        expect(mainRole.verdict).toBe("clear");
        expect(mainRole.verdictCappedBy).toBeUndefined();

        // The cap only ever takes "clear" away.
        const tossUp = top([
            candidate("a", Role.Top, 0.1, 9, { roleShare: 0.1 }),
            candidate("b", Role.Top, 0, 9),
            candidate("c", Role.Top, 0, 9),
            candidate("d", Role.Top, 0, 9),
        ]);
        expect(tossUp.verdict).toBe("toss-up");
        expect(tossUp.verdictCappedBy).toBeUndefined();
    });
});

describe("which candidates take part", () => {
    const list = [
        candidate("banned", Role.Top, 40, 3),
        candidate("a", Role.Top, 10, 3),
        candidate("b", Role.Top, 9, 3),
        candidate("unowned", Role.Top, 9.5, 3),
        candidate("c", Role.Top, -5, 3),
    ];
    const excluded = new Set(["banned", "unowned"]);
    const landscape = describeSuggestions(list, {
        isEligible: (s) => !excluded.has(s.championKey),
    });

    test("an excluded champion is not the leader, not a contender and has no standing", () => {
        const role = landscape.byRole.get(Role.Top)!;
        expect(role.candidates).toBe(3);
        expect(role.leader.championKey).toBe("a");
        expect(role.contenders.map((c) => c.championKey)).toEqual(["a", "b"]);
        expect(landscape.standings.has(suggestionKey("banned", Role.Top))).toBe(
            false,
        );
        expect(
            landscape.standings.has(suggestionKey("unowned", Role.Top)),
        ).toBe(false);
        expect(landscape.standings.size).toBe(3);
    });

    test("excluding a champion gives the same result as a list without it", () => {
        const without = describeSuggestions(
            list.filter((s) => !excluded.has(s.championKey)),
        );
        expect(landscape.byRole.get(Role.Top)).toEqual(
            without.byRole.get(Role.Top)!,
        );
        expect([...landscape.standings]).toEqual([...without.standings]);
    });

    test("with every champion eligible the banned one would have led", () => {
        expect(top(list).leader.championKey).toBe("banned");
    });

    test("a suggestion without evidence and a role with one candidate are skipped", () => {
        const bare: Suggestion = {
            championKey: "bare",
            role: Role.Top,
            draftResult: { totalRating: 99, winrate: 0.9 } as DraftResult,
        };
        const result = describeSuggestions([
            bare,
            candidate("a", Role.Top, 1, 1),
            candidate("b", Role.Top, 0, 1),
            candidate("alone", Role.Middle, 0, 1),
        ]);
        expect(result.byRole.get(Role.Top)!.candidates).toBe(2);
        expect(result.byRole.has(Role.Middle)).toBe(false);
        expect(result.standings.has(suggestionKey("alone", Role.Middle))).toBe(
            false,
        );
    });
});

describe("per role", () => {
    // Every middle candidate is far ahead of every top candidate.
    const list = [
        candidate("m1", Role.Middle, 50, 4),
        candidate("m2", Role.Middle, 49.5, 4),
        candidate("m3", Role.Middle, 49, 4),
        candidate("t1", Role.Top, 10, 2),
        candidate("t2", Role.Top, -10, 2),
    ];

    test("roles are never compared with each other", () => {
        const landscape = describeSuggestions(list);
        expect([...landscape.byRole.keys()].sort()).toEqual([
            Role.Top,
            Role.Middle,
        ]);
        const topRole = landscape.byRole.get(Role.Top)!;
        expect(topRole.verdict).toBe("clear");
        expect(topRole.leader.championKey).toBe("t1");
        expect(landscape.byRole.get(Role.Middle)!.verdict).toBe("toss-up");

        // The same numbers as each role on its own.
        expect(topRole).toEqual(top(list.filter((s) => s.role === Role.Top)));
        const standing = landscape.standings.get(
            suggestionKey("t1", Role.Top),
        )!;
        expect(standing.pBest).toBeCloseTo(1, 6);
        expect(standing.estimate).toBeCloseTo(10, 12);
    });

    test("the roles option limits the work to those roles", () => {
        const landscape = describeSuggestions(list, { roles: [Role.Top] });
        expect([...landscape.byRole.keys()]).toEqual([Role.Top]);
        expect(landscape.standings.size).toBe(2);
    });

    test("a champion that is a candidate in two roles has a standing in each", () => {
        const landscape = describeSuggestions([
            candidate("flex", Role.Top, 5, 2),
            candidate("t", Role.Top, 0, 2),
            candidate("flex", Role.Middle, -5, 2),
            candidate("m", Role.Middle, 0, 2),
        ]);
        expect(
            landscape.standings.get(suggestionKey("flex", Role.Top))!.tier,
        ).toBe("leader");
        expect(
            landscape.standings.get(suggestionKey("flex", Role.Middle))!.tier,
        ).not.toBe("leader");
    });
});

describe("when the table's order is not the order of the estimates", () => {
    // At another risk level the shown win rate ranks "swingy" first, while
    // the measured estimates rank "steady" first.
    const list = [
        candidate("swingy", Role.Top, 4, 6, { shown: 14 }),
        candidate("steady", Role.Top, 6, 2, { shown: 7 }),
        candidate("rest", Role.Top, -6, 2, { shown: -6 }),
    ];

    test("the verdict names the leader by estimate and says it is not shown first", () => {
        const landscape = top(list);
        expect(landscape.leader.championKey).toBe("steady");
        expect(landscape.shownFirst).toEqual({
            championKey: "swingy",
            role: Role.Top,
        });
        expect(landscape.leaderShownFirst).toBe(false);
    });

    test("the order of the list changes nothing (favourites at top, a user sort)", () => {
        const reference = describeSuggestions(list);
        for (const order of [
            [2, 1, 0],
            [1, 0, 2],
            [1, 2, 0],
        ]) {
            const shuffled = describeSuggestions(order.map((i) => list[i]!));
            expect(shuffled.byRole.get(Role.Top)).toEqual(
                reference.byRole.get(Role.Top)!,
            );
            for (const [key, standing] of reference.standings) {
                expect(shuffled.standings.get(key)).toEqual(standing);
            }
        }
    });

    test("ties are settled by champion key, not by position", () => {
        const tied = [
            candidate("b", Role.Top, 3, 2),
            candidate("a", Role.Top, 3, 2),
        ];
        expect(top(tied).leader.championKey).toBe("a");
        expect(top([...tied].reverse()).leader.championKey).toBe("a");
        expect(top(tied).leaderShownFirst).toBe(true);
    });

    test("at the medium risk level the leader is the row shown first", () => {
        const medium = top([
            candidate("a", Role.Top, 4, 6),
            candidate("b", Role.Top, 6, 2),
        ]);
        expect(medium.leader.championKey).toBe("b");
        expect(medium.shownFirst.championKey).toBe("b");
        expect(medium.leaderShownFirst).toBe(true);
    });
});

describe("contenders", () => {
    test("the shortest run from the top that holds the contender probability", () => {
        const list = ["a", "b", "c", "d", "e", "f", "g", "h"].map((key, i) =>
            candidate(key, Role.Top, -i, 4),
        );
        const landscape = describeSuggestions(list);
        const role = landscape.byRole.get(Role.Top)!;
        const held = role.contenders.reduce((sum, c) => sum + c.pBest, 0);
        expect(held).toBeGreaterThanOrEqual(CONTENDER_PROBABILITY);
        expect(held - role.contenders.at(-1)!.pBest).toBeLessThan(
            CONTENDER_PROBABILITY,
        );
        expect(role.contenders[0]!.championKey).toBe(role.leader.championKey);

        const tiers = list.map(
            (s) =>
                landscape.standings.get(suggestionKey(s.championKey, s.role))!
                    .tier,
        );
        expect(tiers[0]).toBe("leader");
        expect(tiers.filter((tier) => tier === "contender")).toHaveLength(
            role.contenders.length - 1,
        );
        expect(tiers.lastIndexOf("contender")).toBe(role.contenders.length - 1);
        expect(tiers.at(-1)).toBe("rest");
    });

    test("more contenders than a renderer names are counted", () => {
        const many = top(
            Array.from({ length: 12 }, (_, i) =>
                candidate(`c${String(i).padStart(2, "0")}`, Role.Top, 0, 5),
            ),
        );
        expect(many.contenders).toHaveLength(10);
        expect(many.contendersNotShown).toBe(10 - MAX_CONTENDERS_SHOWN);

        const few = top([
            candidate("a", Role.Top, 0, 5),
            candidate("b", Role.Top, 0, 5),
        ]);
        expect(few.contendersNotShown).toBe(0);
    });
});

describe("edge over the field and the list-level line", () => {
    test("each term is taken over the mean of that term among the candidates", () => {
        const landscape = describeSuggestions([
            candidate("a", Role.Top, 12, 2, { terms: [6, 2, 4] }),
            candidate("b", Role.Top, 0, 2, { terms: [0, -2, 2] }),
            candidate("c", Role.Top, -6, 2, { terms: [-3, 0, -3] }),
        ]);
        const a = landscape.standings.get(suggestionKey("a", Role.Top))!;
        expect(a.edge).toEqual({ champion: 5, duo: 2, matchup: 3, total: 10 });
        expect(a.estimate).toBe(10);
        expect(a.errorSd).toBe(2);
        for (const standing of landscape.standings.values()) {
            expect(standing.edge.total).toBeCloseTo(
                standing.edge.champion +
                    standing.edge.duo +
                    standing.edge.matchup,
                12,
            );
        }
        const totals = [...landscape.standings.values()].map(
            (standing) => standing.edge.total,
        );
        expect(totals.reduce((sum, total) => sum + total, 0)).toBeCloseTo(0);
    });

    test("spread, leader edge and resolution", () => {
        const role = top([
            candidate("a", Role.Top, 9, 3),
            candidate("b", Role.Top, 3, 3),
            candidate("c", Role.Top, 0, 3),
            candidate("d", Role.Top, -3, 3),
            candidate("e", Role.Top, -9, 3),
        ]);
        // Sample variance of 9, 3, 0, -3, -9 is 45; every error variance 9.
        expect(role.spread).toBeCloseTo(Math.sqrt(45), 12);
        expect(role.leaderEdge).toBe(9);
        expect(role.resolution).toBeCloseTo(45 / 54, 12);

        // The same estimates with large errors: the order carries little.
        const noisy = top(
            [9, 3, 0, -3, -9].map((total, i) =>
                candidate(`c${i}`, Role.Top, total, 20),
            ),
        );
        expect(noisy.resolution).toBeCloseTo(45 / 445, 12);

        // Unequal errors count by their variances: 1, 4, 9, 16 and 100
        // average 26.
        const uneven = top(
            [9, 3, 0, -3, -9].map((total, i) =>
                candidate(`c${i}`, Role.Top, total, [1, 2, 3, 4, 10][i]!),
            ),
        );
        expect(uneven.resolution).toBeCloseTo(45 / 71, 12);

        // An even number of candidates: the median is between the two
        // middle ones.
        expect(
            top([
                candidate("a", Role.Top, 8, 1),
                candidate("b", Role.Top, 4, 1),
                candidate("c", Role.Top, 2, 1),
                candidate("d", Role.Top, 0, 1),
            ]).leaderEdge,
        ).toBe(5);
    });
});

describe("on the output of getSuggestions", () => {
    const full = syntheticField(31, 8);
    const current = currentPatchOf(full);
    const team = new Map<Role, string>([
        [Role.Jungle, "c10"],
        [Role.Support, "c40"],
    ]);
    const enemy = new Map<Role, string>([
        [Role.Top, "c01"],
        [Role.Middle, "c21"],
        [Role.Bottom, "c31"],
    ]);
    const suggest = (riskLevel: "medium" | "very-high" | "very-low") =>
        getSuggestions(current, full, team, enemy, {
            riskLevel,
            ignoreChampionWinrates: false,
            minGames: 0,
        });

    test("each open role gets a landscape; allies and enemies are in every error", () => {
        const suggestions = suggest("medium");
        const landscape = describeSuggestions(suggestions);
        expect([...landscape.byRole.keys()].sort()).toEqual(
            ROLES.filter((role) => !team.has(role)),
        );
        for (const role of landscape.byRole.values()) {
            const inRole = suggestions.filter((s) => s.role === role.role);
            expect(role.candidates).toBe(inRole.length);
            let held = 0;
            for (const s of inRole) {
                const standing = landscape.standings.get(
                    suggestionKey(s.championKey, s.role),
                )!;
                held += standing.pBest;
                expect(standing.errorSd).toBe(s.evidence!.errorSd);
                // Two duo terms and three matchup terms besides the
                // champion term.
                expect(standing.errorSd).toBeGreaterThan(5);
            }
            expect(held).toBeCloseTo(1, 9);
            expect(role.leaderShownFirst).toBe(true);
            expect(role.resolution).toBeGreaterThan(0);
            expect(role.resolution).toBeLessThan(1);
        }
    });

    test("the row edges are the differences of the shown draft ratings", () => {
        const suggestions = suggest("very-high");
        const landscape = describeSuggestions(suggestions);
        const inTop = suggestions.filter((s) => s.role === Role.Top);
        const mean =
            inTop.reduce((sum, s) => sum + s.draftResult.totalRating, 0) /
            inTop.length;
        for (const s of inTop) {
            expect(
                landscape.standings.get(suggestionKey(s.championKey, s.role))!
                    .edge.total,
            ).toBeCloseTo(s.draftResult.totalRating - mean, 9);
        }
    });

    test("leader, verdict, contenders and probabilities are the same at every risk level", () => {
        const reference = describeSuggestions(suggest("medium"));
        for (const riskLevel of ["very-high", "very-low"] as const) {
            const landscape = describeSuggestions(suggest(riskLevel));
            for (const [role, expected] of reference.byRole) {
                const actual = landscape.byRole.get(role)!;
                expect(actual.leader).toEqual(expected.leader);
                expect(actual.verdict).toBe(expected.verdict);
                expect(actual.contenders).toEqual(expected.contenders);
                expect(actual.spread).toBe(expected.spread);
                expect(actual.resolution).toBe(expected.resolution);
            }
            for (const [key, expected] of reference.standings) {
                const actual = landscape.standings.get(key)!;
                expect(actual.pBest).toBe(expected.pBest);
                expect(actual.tier).toBe(expected.tier);
                expect(actual.estimate).toBe(expected.estimate);
            }
        }
    });

    test("shownFirst is the eligible row with the highest shown win rate", () => {
        const suggestions = suggest("very-high");
        const landscape = describeSuggestions(suggestions);
        for (const role of landscape.byRole.values()) {
            const first = suggestions.find((s) => s.role === role.role)!;
            expect(role.shownFirst.championKey).toBe(first.championKey);
            expect(role.leaderShownFirst).toBe(
                first.championKey === role.leader.championKey,
            );
        }
    });
});
