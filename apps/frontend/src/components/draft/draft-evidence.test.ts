import { describe, expect, test } from "bun:test";
import type { DraftResult } from "@draftgap/core/src/draft/analysis";
import {
    describeSuggestions,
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
    VERDICT_WORD,
    contentionRuns,
    edgeTerms,
    edgeTitle,
    formatPoints,
    sameTableLayout,
    standingTitle,
    tableLayout,
    thinTermTitle,
    thinTermWarning,
} from "./draft-evidence";

function suggestion(
    championKey: string,
    role: Role,
    total: number,
    evidence: Partial<SuggestionEvidence> = {},
) {
    const terms = { champion: total, lane: 0, otherMatchups: 0, total };
    return {
        championKey,
        role,
        score: total,
        draftResult: { totalRating: total, winrate: 0.5 } as DraftResult,
        evidence: {
            own: terms,
            measured: terms,
            errorSd: 2,
            games: 10_000,
            roleShare: 1,
            synergy: 0,
            pickShare: 0.05,
            ...evidence,
        },
    } satisfies Suggestion;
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
        texts.push(VERDICT_WORD[verdict]);
        for (const capped of [false, true]) {
            const landscape = roleLandscape({
                verdict,
                ...(capped ? { verdictCappedBy: "role-share" } : {}),
            });
            for (const tier of ["leader", "contender"] as const) {
                texts.push(
                    standingTitle(
                        { tier, role: Role.Middle } as SuggestionStanding,
                        landscape,
                        "Ahri",
                        "mid candidates",
                    ),
                );
            }
        }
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

describe("every text of a standing", () => {
    test("says nothing of rows or order", () => {
        for (const text of everyText()) {
            expect(text).not.toMatch(/first row|top row|row 1|\branked?\b/i);
        }
    });

    test("does not claim that a pick is the right one or show a probability", () => {
        for (const text of everyText()) {
            expect(text).not.toMatch(FORBIDDEN);
            expect(text).not.toMatch(/\d\s?%.*\b(best|leader)\b/i);
        }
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

    test("a leader held back by its role share is not said to have others close", () => {
        const text = title("leader", {
            verdict: "lean",
            verdictCappedBy: "role-share",
        });
        expect(text).toContain("(lean)");
        expect(text).toContain("well ahead");
        expect(text).toContain("mostly in other roles");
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
        edge: { champion: 15, lane: 90, otherMatchups: -3, total: 102 },
    };

    test("own, lane, other enemies, sized against a fixed scale", () => {
        const terms = edgeTerms(standing);
        expect(terms.map((term) => term.key)).toEqual([
            "own",
            "lane",
            "others",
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
            "points against the average of the mid candidates",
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
        expect(thinTermTitle(thin, "Brand")).not.toMatch(FORBIDDEN);
    });
});

describe("a suggestion without evidence", () => {
    test("has no standing and no warning", () => {
        const bare: Suggestion = {
            championKey: "a",
            role: Role.Middle,
            score: 30,
            draftResult: { totalRating: 30, winrate: 0.54 } as DraftResult,
        };
        const landscape = describeSuggestions([
            bare,
            { ...bare, championKey: "b" },
        ]);
        expect(landscape.byRole.size).toBe(0);
        expect(landscape.standings.size).toBe(0);
        expect(thinTermWarning(bare.evidence)).toBeNull();
    });
});

describe("tableLayout", () => {
    test("a narrow table adds nothing and keeps its width", () => {
        // 1100 and 1024 windows, and a phone.
        for (const width of [0, 358, 397, 473]) {
            expect(tableLayout(width, false)).toEqual({
                allies: false,
                edge: false,
                railRoom: false,
            });
        }
    });

    test("parts come in as the table widens, the allies before the edge bars", () => {
        // A 1190 window: room for the rail and the allies. 1280: the same.
        for (const width of [563, 621]) {
            expect(tableLayout(width, false)).toEqual({
                allies: true,
                edge: false,
                railRoom: true,
            });
        }
        // 1366 and wider: the edge bars.
        for (const width of [707, 781, 941, 1216]) {
            expect(tableLayout(width, false)).toEqual({
                allies: true,
                edge: true,
                railRoom: true,
            });
        }
    });

    test("with the advanced win rates the allies stay and the edge bars are never shown", () => {
        expect(tableLayout(621, true)).toEqual({
            allies: true,
            edge: false,
            railRoom: false,
        });
        // 1366 and wider: room for the rail.
        for (const width of [707, 1216]) {
            expect(tableLayout(width, true)).toEqual({
                allies: true,
                edge: false,
                railRoom: true,
            });
        }
    });

    test("two widths between the same steps are the same layout", () => {
        expect(
            sameTableLayout(tableLayout(700, false), tableLayout(720, false)),
        ).toBe(true);
        expect(
            sameTableLayout(tableLayout(680, false), tableLayout(700, false)),
        ).toBe(false);
    });
});
