import { describe, expect, test } from "bun:test";
import type { DraftResult } from "@draftgap/core/src/draft/analysis";
import type { CounterExposure } from "@draftgap/core/src/draft/exposure";
import {
    describeSuggestions,
    suggestionKey,
    type RoleLandscape,
    type SuggestionStanding,
} from "@draftgap/core/src/draft/landscape";
import type {
    Suggestion,
    SuggestionEvidence,
} from "@draftgap/core/src/draft/suggestions";
import { Role } from "@draftgap/core/src/models/Role";
import {
    EDGE_BAR_FULL_RATING,
    THIN_TERM_MIN_ERROR_SHARE,
    VERDICT_TEXT,
    contentionRuns,
    edgeTerms,
    edgeTitle,
    formatPoints,
    listSentence,
    namedSuggestions,
    offRole,
    offRoleText,
    plainText,
    sameTableLayout,
    shownFirstSentence,
    standingTitle,
    summarizeExposure,
    summarizeList,
    summarizeVerdict,
    tableLayout,
    thinTermTitle,
    thinTermWarning,
    verdictSentence,
    verdictTitle,
} from "./draft-evidence";

const NAMES: Record<string, string> = {
    a: "Ahri",
    b: "Brand",
    c: "Corki",
    d: "Diana",
    e: "Ekko",
    f: "Fizz",
    g: "Galio",
};
const name = (championKey: string) => NAMES[championKey] ?? championKey;

function suggestion(
    championKey: string,
    role: Role,
    total: number,
    evidence: Partial<SuggestionEvidence> = {},
) {
    const terms = { champion: total, duo: 0, matchup: 0, total };
    return {
        championKey,
        role,
        draftResult: { totalRating: total, winrate: 0.5 } as DraftResult,
        evidence: {
            own: terms,
            measured: terms,
            errorSd: 2,
            games: 10_000,
            roleShare: 1,
            pickShare: 0.05,
            ...evidence,
        },
    } satisfies Suggestion;
}

function landscapeOf(suggestions: Suggestion[], role: Role = Role.Middle) {
    return describeSuggestions(suggestions).byRole.get(role)!;
}

function roleLandscape(overrides: Partial<RoleLandscape> = {}): RoleLandscape {
    return {
        role: Role.Middle,
        candidates: 40,
        leader: { championKey: "a", role: Role.Middle, pBest: 0.3 },
        verdict: "toss-up",
        shownFirst: { championKey: "a", role: Role.Middle },
        leaderShownFirst: true,
        contenders: ["a", "b", "c"].map((championKey) => ({
            championKey,
            role: Role.Middle,
            pBest: 0.3,
        })),
        contendersNotShown: 0,
        effectiveContenders: 3,
        spread: 14,
        leaderEdge: 20,
        resolution: 0.7,
        ...overrides,
    };
}

// What no text a player reads may contain: a claim that a pick is the right
// one, or a probability.
const FORBIDDEN =
    /\b(best|better|optimal|should|trap|sleeper|probab\w*|chance|likely)\b/i;

function everyText() {
    const texts: string[] = [];
    for (const verdict of ["clear", "lean", "toss-up"] as const) {
        texts.push(VERDICT_TEXT[verdict].label, VERDICT_TEXT[verdict].title);
        for (const contenders of [1, 2, 3, 9]) {
            for (const capped of [false, true]) {
                const landscape = roleLandscape({
                    verdict,
                    ...(capped ? { verdictCappedBy: "role-share" } : {}),
                    contenders: ["a", "b", "c", "d", "e", "f", "g", "h", "i"]
                        .slice(0, contenders)
                        .map((championKey) => ({
                            championKey,
                            role: Role.Middle,
                            pBest: 0.1,
                        })),
                    contendersNotShown: Math.max(0, contenders - 5),
                    leaderShownFirst: false,
                    shownFirst: { championKey: "b", role: Role.Middle },
                });
                const summary = summarizeVerdict(landscape, 0.2);
                texts.push(
                    plainText(verdictSentence(summary), name),
                    plainText(shownFirstSentence(summary), name),
                    verdictTitle(summary),
                    standingTitle(
                        {
                            tier: "leader",
                            role: Role.Middle,
                        } as SuggestionStanding,
                        landscape,
                        "Ahri",
                        "mid candidates",
                    ),
                    standingTitle(
                        {
                            tier: "contender",
                            role: Role.Middle,
                        } as SuggestionStanding,
                        landscape,
                        "Ahri",
                        "mid candidates",
                    ),
                );
            }
        }
    }
    for (const resolution of [0.95, 0.7, 0.4]) {
        const list = listSentence(
            summarizeList(roleLandscape({ resolution })),
            "mid candidates",
            0,
        );
        texts.push(list.label, list.title);
    }
    return texts;
}

describe("formatPoints", () => {
    test("shows a rating as signed points of win rate with one decimal", () => {
        // 1 point of win rate near 50% is about 6.95 rating.
        expect(formatPoints(6.95)).toBe("+1.0");
        expect(formatPoints(-13.9)).toBe("−2.0");
        expect(formatPoints(0.1)).toBe("0.0");
        expect(formatPoints(-0.1)).toBe("0.0");
    });
});

describe("the verdict sentence", () => {
    test("names the leader and says nothing of rows or order", () => {
        for (const text of everyText()) {
            expect(text).not.toMatch(/first row|top row|row 1|\branked?\b/i);
        }
        for (const verdict of ["clear", "lean", "toss-up"] as const) {
            const summary = summarizeVerdict(
                roleLandscape({ verdict }),
                undefined,
            );
            expect(plainText(verdictSentence(summary), name)).toStartWith(
                "Ahri ",
            );
        }
    });

    test("no text claims that a pick is the right one or shows a probability", () => {
        for (const text of everyText()) {
            expect(text).not.toMatch(FORBIDDEN);
            expect(text).not.toMatch(/\d\s?%.*\b(best|leader)\b/i);
        }
    });

    test("a toss-up names the group and how many more there are", () => {
        const keys = ["a", "b", "c", "d", "e", "f", "g"];
        const summary = summarizeVerdict(
            roleLandscape({
                contenders: keys.map((championKey) => ({
                    championKey,
                    role: Role.Middle,
                    pBest: 0.1,
                })),
                contendersNotShown: 2,
            }),
            undefined,
        );
        expect(summary.named.map((ref) => ref.championKey)).toEqual([
            "b",
            "c",
            "d",
            "e",
        ]);
        expect(plainText(verdictSentence(summary), name)).toBe(
            "Ahri is highest, but Brand, Corki, Diana, Ekko and 2 more are too close to tell apart.",
        );
    });

    test("one other contender reads in the singular", () => {
        const summary = summarizeVerdict(
            roleLandscape({
                contenders: ["a", "b"].map((championKey) => ({
                    championKey,
                    role: Role.Middle,
                    pBest: 0.4,
                })),
            }),
            undefined,
        );
        expect(plainText(verdictSentence(summary), name)).toBe(
            "Ahri is highest, but Brand is too close to tell apart.",
        );
    });

    test("a clear leader with nobody close is one short sentence", () => {
        const summary = summarizeVerdict(
            roleLandscape({
                verdict: "clear",
                contenders: [
                    { championKey: "a", role: Role.Middle, pBest: 0.9 },
                ],
            }),
            undefined,
        );
        expect(plainText(verdictSentence(summary), name)).toBe(
            "Ahri stands apart from the others on these numbers.",
        );
    });

    test("a leader held back by its role share says why, with its share", () => {
        const landscape = landscapeOf([
            suggestion("a", Role.Middle, 60, { roleShare: 0.07 }),
            suggestion("b", Role.Middle, 20),
            suggestion("c", Role.Middle, 10),
        ]);
        expect(landscape.verdict).toBe("lean");
        expect(landscape.verdictCappedBy).toBe("role-share");

        const summary = summarizeVerdict(landscape, 0.07);
        expect(summary.heldBackRoleShare).toBe(0.07);
        expect(plainText(verdictSentence(summary), name)).toBe(
            "Ahri is well ahead on these numbers, but only 7% of its games are mid: the numbers describe the players who take it there, not everyone who might.",
        );
    });

    test("says which champion has the highest shown win rate when it is not the leader", () => {
        const same = summarizeVerdict(roleLandscape(), undefined);
        expect(same.shownFirst).toBeUndefined();
        expect(shownFirstSentence(same)).toEqual([]);

        const other = summarizeVerdict(
            roleLandscape({
                leaderShownFirst: false,
                shownFirst: { championKey: "c", role: Role.Middle },
            }),
            undefined,
        );
        expect(plainText(shownFirstSentence(other), name)).toBe(
            "At this risk level Corki shows the highest win rate; the verdict is always measured at Medium.",
        );
    });
});

describe("the standing of a row", () => {
    const title = (
        tier: "leader" | "contender" | "rest",
        overrides: Partial<RoleLandscape>,
    ) =>
        standingTitle(
            { tier, role: Role.Middle } as SuggestionStanding,
            roleLandscape(overrides),
            "Ahri",
            "mid favourites",
        );

    test("a contender is too close to tell apart only in a toss-up", () => {
        expect(title("contender", { verdict: "toss-up" })).toContain(
            "too close to Ahri to tell apart",
        );
        for (const overrides of [
            { verdict: "lean" },
            { verdict: "clear" },
            { verdict: "lean", verdictCappedBy: "role-share" },
        ] as const) {
            const text = title("contender", overrides);
            expect(text).toContain("Ahri");
            expect(text).not.toContain("tell apart");
        }
        expect(title("contender", { verdict: "lean" })).toContain(
            "close behind Ahri",
        );
        expect(title("contender", { verdict: "clear" })).toContain(
            "well ahead",
        );
        expect(
            title("contender", {
                verdict: "lean",
                verdictCappedBy: "role-share",
            }),
        ).toContain("well ahead");
    });

    test("the leader is named highest of the pool that was compared", () => {
        expect(title("leader", { verdict: "lean" })).toBe(
            "Highest estimate of the mid favourites (lean).",
        );
        expect(title("rest", {})).toBe("");
    });
});

describe("the tooltip of the verdict tag", () => {
    test("a verdict held back does not say that others are close", () => {
        const lean = summarizeVerdict(roleLandscape({ verdict: "lean" }), 0.8);
        expect(verdictTitle(lean)).toBe(VERDICT_TEXT.lean.title);

        const held = summarizeVerdict(
            roleLandscape({ verdict: "lean", verdictCappedBy: "role-share" }),
            0.2,
        );
        expect(verdictTitle(held)).not.toContain("close");
        expect(verdictTitle(held)).toContain("other roles");
    });
});

describe("the list sentence", () => {
    test("gives the spread in points and how much of it the data resolve", () => {
        const sentence = (resolution: number, visiblePicks = 3) =>
            listSentence(
                summarizeList(roleLandscape({ spread: 13.9, resolution })),
                "mid candidates",
                visiblePicks,
            );
        expect(sentence(0.9).label).toBe(
            "40 mid candidates, typically ±2.0 pp from their average. Little of that is noise.",
        );
        expect(sentence(0.7).label).toEndWith("Part of that is noise.");
        expect(sentence(0.5).label).toEndWith(
            "The margin of error is about as large.",
        );
        expect(sentence(0.9).title).not.toContain("No picks are visible");
        expect(sentence(0.9, 0).title).toContain("No picks are visible");
    });
});

describe("namedSuggestions", () => {
    const list = [
        suggestion("a", Role.Middle, 30),
        suggestion("b", Role.Middle, 29),
        suggestion("c", Role.Middle, 28),
        suggestion("d", Role.Middle, -40),
        suggestion("e", Role.Top, 30),
        suggestion("f", Role.Top, 29),
    ];

    test("one role listed: the contenders its sentence names", () => {
        const landscape = describeSuggestions(list, { roles: [Role.Middle] });
        const named = namedSuggestions(landscape);
        expect(named.has(suggestionKey("a", Role.Middle))).toBe(true);
        expect(named.has(suggestionKey("b", Role.Middle))).toBe(true);
        expect(named.has(suggestionKey("d", Role.Middle))).toBe(false);
    });

    test("several roles listed: each role's leader only", () => {
        const named = namedSuggestions(describeSuggestions(list));
        expect([...named].sort()).toEqual(
            [
                suggestionKey("a", Role.Middle),
                suggestionKey("e", Role.Top),
            ].sort(),
        );
    });

    test("no list, nothing named", () => {
        expect(namedSuggestions(describeSuggestions([])).size).toBe(0);
    });
});

describe("contentionRuns", () => {
    test("joins neighbours into a bracket when one role is listed", () => {
        expect(
            contentionRuns([true, true, true, false, true, false], true),
        ).toEqual(["start", "middle", "end", undefined, "single", undefined]);
    });

    test("a pinned row above the group does not open the bracket", () => {
        expect(contentionRuns([false, false, true, true], true)).toEqual([
            undefined,
            undefined,
            "start",
            "end",
        ]);
    });

    test("every row stands on its own when several roles are listed", () => {
        expect(contentionRuns([true, true, false, true], false)).toEqual([
            "single",
            "single",
            undefined,
            "single",
        ]);
    });
});

describe("the edge split", () => {
    const standing: SuggestionStanding = {
        championKey: "a",
        role: Role.Middle,
        tier: "leader",
        pBest: 0.5,
        estimate: 30,
        errorSd: 8,
        edge: { champion: 15, duo: -3, matchup: 90, total: 102 },
    };

    test("is in the order of the Draft Analysis tab, sized against a fixed scale", () => {
        const terms = edgeTerms(standing);
        expect(terms.map((term) => term.key)).toEqual([
            "own",
            "matchups",
            "duos",
        ]);
        expect(terms[0]!.fraction).toBeCloseTo(15 / EDGE_BAR_FULL_RATING);
        // Longer than the scale: cut off, not rescaled.
        expect(terms[1]!.fraction).toBe(1);
        expect(terms[2]!.fraction).toBeLessThan(0);
    });

    test("the detail gives each term in points and what the edge is over", () => {
        const title = edgeTitle(standing, "Ahri", "mid candidates");
        expect(title.heading).toStartWith("Ahri: +");
        expect(title.heading).toEndWith(
            "pp against the average of the mid candidates",
        );
        expect(title.rows.map((row) => row.value)).toEqual([
            formatPoints(15),
            formatPoints(90),
            formatPoints(-3),
        ]);
    });
});

describe("what qualifies a row", () => {
    const thin = {
        kind: "matchup" as const,
        championKey: "b",
        role: Role.Support,
        games: 577.4,
        priorGames: 710,
        errorShare: 0.92,
    };

    test("a thin pair is flagged only when it carries much of the error", () => {
        expect(thinTermWarning(undefined)).toBeNull();
        expect(thinTermWarning(suggestion("a", 2, 0).evidence)).toBeNull();
        expect(
            thinTermWarning(
                suggestion("a", 2, 0, {
                    thinTerm: {
                        ...thin,
                        errorShare: THIN_TERM_MIN_ERROR_SHARE - 0.01,
                    },
                }).evidence,
            ),
        ).toBeNull();
        expect(
            thinTermWarning(suggestion("a", 2, 0, { thinTerm: thin }).evidence),
        ).toBe(thin);
    });

    test("the thin pair is named with its games", () => {
        expect(thinTermTitle(thin, "Brand")).toStartWith(
            "Thin data: 577 games against Brand (support).",
        );
        expect(thinTermTitle({ ...thin, kind: "duo" }, "Brand")).toStartWith(
            "Thin data: 577 games with Brand (support).",
        );
        expect(thinTermTitle(thin, "Brand")).not.toMatch(FORBIDDEN);
    });

    test("off role: under half of its games here and more of them elsewhere", () => {
        // top, jungle, mid, bot, support
        const mostlyMid = [0, 0, 9_000, 700, 300];
        const off = offRole(Role.Bottom, 0.07, mostlyMid)!;
        expect(off.mainRole).toBe(Role.Middle);
        expect(offRoleText(off, Role.Bottom, "Ahri").label).toBe("mostly mid");
        expect(offRoleText(off, Role.Bottom, "Ahri").short).toBe("mid");
        expect(offRoleText(off, Role.Bottom, "Ahri").title).toStartWith(
            "Ahri is played mostly mid: 7% of its games are bot.",
        );

        // No single role holds half of the games.
        const flex = offRole(Role.Top, 0.25, [2_500, 0, 4_000, 0, 3_500])!;
        expect(flex.mainRole).toBe(Role.Middle);
        expect(offRoleText(flex, Role.Top, "Ahri").label).toBe("more mid");
    });

    test("no mark in the champion's main role, or without a role share", () => {
        expect(offRole(Role.Middle, 0.9, [0, 0, 9_000, 1_000, 0])).toBeNull();
        // Under half, but no other role has more.
        expect(
            offRole(Role.Middle, 0.4, [3_000, 0, 4_000, 0, 3_000]),
        ).toBeNull();
        expect(offRole(Role.Middle, undefined, [0, 0, 1, 0, 0])).toBeNull();
        expect(offRole(Role.Middle, 0.1, [0, 0, 0, 0, 0])).toBeNull();
    });
});

describe("counter-exposure", () => {
    const ok: CounterExposure = {
        enemyRole: Role.Bottom,
        status: "ok",
        tailMean: -11.9,
        mean: 0.2,
        dataShare: 0.6,
        answers: 30,
        counters: [
            { championKey: "b", rating: -16.7, games: 1200, pickShare: 0.03 },
            { championKey: "c", rating: -12.5, games: 900, pickShare: 0.05 },
            { championKey: "d", rating: -11.1, games: 800, pickShare: 0.02 },
        ],
    };
    const thin: CounterExposure = {
        enemyRole: Role.Support,
        status: "not-enough-data",
        mean: 0.1,
        dataShare: 0.15,
        answers: 38,
        // Present in the data, but not to be shown.
        counters: [
            { championKey: "e", rating: -30, games: 90, pickShare: 0.01 },
        ],
    };

    test("no open lane role, nothing to show", () => {
        expect(summarizeExposure([], "the enemy", name)).toBeNull();
    });

    test("names the answers and gives the number behind them", () => {
        const summary = summarizeExposure([ok], "the enemy", name)!;
        expect(summary.status).toBe("ok");
        expect(summary.answers.map((answer) => answer.championKey)).toEqual([
            "b",
            "c",
            "d",
        ]);
        expect(summary.lines[0]!.text).toBe(
            "Open bot picks: its players fall furthest short of what the two win rates predict against Brand −2.4, Corki −1.8, Diana −1.6 (pp). The lower quarter of its matchups, with the margin of error counted in, averages −1.7 pp.",
        );
        expect(summary.note).toBe(
            "The data cannot say how often the enemy picks one of them.",
        );
    });

    test("not enough data is said plainly, with no number and no answers", () => {
        const summary = summarizeExposure([thin], "the enemy", name)!;
        expect(summary.status).toBe("not-enough-data");
        expect(summary.answers).toEqual([]);
        expect(summary.lines[0]!.text).toBe(
            "Open support picks: not enough data.",
        );
        expect(summary.lines[0]!.text).not.toMatch(/\d/);
    });

    test("two open roles: answers come only from the role that has data", () => {
        const summary = summarizeExposure([ok, thin], "your team", name)!;
        expect(summary.status).toBe("ok");
        expect(summary.answers.map((answer) => answer.championKey)).toEqual([
            "b",
            "c",
            "d",
        ]);
        expect(summary.lines.map((line) => line.enemyRole)).toEqual([
            Role.Bottom,
            Role.Support,
        ]);
        expect(summary.note).toContain("your team");
    });

    test("two roles with data: the lowest three across both", () => {
        const support: CounterExposure = {
            ...ok,
            enemyRole: Role.Support,
            counters: [
                {
                    championKey: "f",
                    rating: -14,
                    games: 1500,
                    pickShare: 0.04,
                },
            ],
        };
        const summary = summarizeExposure([ok, support], "the enemy", name)!;
        expect(summary.answers.map((answer) => answer.championKey)).toEqual([
            "b",
            "f",
            "c",
        ]);
    });

    test("enough data and no answer below zero", () => {
        const summary = summarizeExposure(
            [{ ...ok, counters: [] }],
            "the enemy",
            name,
        )!;
        expect(summary.status).toBe("ok");
        expect(summary.answers).toEqual([]);
        expect(summary.lines[0]!.text).toBe(
            "Open bot picks: the lower quarter of its matchups, with the margin of error counted in, averages −1.7 pp.",
        );
    });
});

describe("a suggestion without evidence", () => {
    test("has no standing, no warning and takes no part in a verdict", () => {
        const bare: Suggestion = {
            championKey: "a",
            role: Role.Middle,
            draftResult: { totalRating: 30, winrate: 0.54 } as DraftResult,
        };
        const landscape = describeSuggestions([
            bare,
            { ...bare, championKey: "b" },
        ]);
        expect(landscape.byRole.size).toBe(0);
        expect(namedSuggestions(landscape).size).toBe(0);
        expect(thinTermWarning(bare.evidence)).toBeNull();
        expect(offRole(bare.role, bare.evidence?.roleShare, [])).toBeNull();
    });
});

describe("tableLayout", () => {
    test("a narrow table adds nothing and keeps its width", () => {
        // 1100 and 1024 windows, and a phone.
        for (const width of [0, 358, 397, 473]) {
            expect(tableLayout(width, false)).toEqual({
                offRole: "none",
                capName: false,
                edge: false,
                answers: false,
                railRoom: false,
            });
        }
    });

    test("parts come in as the table widens", () => {
        // A 1190 window: the mark's role.
        expect(tableLayout(563, false)).toMatchObject({
            offRole: "short",
            capName: true,
            edge: false,
            answers: false,
            railRoom: true,
        });
        // 1280: the edge bars.
        expect(tableLayout(621, false)).toMatchObject({
            offRole: "short",
            edge: true,
            answers: false,
        });
        // 1366: the mark's word.
        expect(tableLayout(707, false)).toMatchObject({
            offRole: "word",
            edge: true,
            answers: false,
        });
        // 1440: the answers.
        expect(tableLayout(781, false)).toMatchObject({
            offRole: "word",
            capName: true,
            edge: true,
            answers: true,
        });
        // Wide enough for any name.
        expect(tableLayout(1216, false).capName).toBe(false);
    });

    test("with the advanced win rates the edge bars are never shown", () => {
        expect(tableLayout(781, true)).toEqual({
            offRole: "none",
            capName: false,
            edge: false,
            answers: false,
            railRoom: false,
        });
        expect(tableLayout(1216, true)).toEqual({
            offRole: "word",
            capName: false,
            edge: false,
            answers: true,
            railRoom: true,
        });
    });

    test("two widths between the same steps are the same layout", () => {
        expect(
            sameTableLayout(tableLayout(630, false), tableLayout(650, false)),
        ).toBe(true);
        expect(
            sameTableLayout(tableLayout(650, false), tableLayout(670, false)),
        ).toBe(false);
    });
});
