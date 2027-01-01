import { describe, expect, test } from "bun:test";
import type { DraftResult } from "@draftgap/core/src/draft/analysis";
import { describeSuggestions } from "@draftgap/core/src/draft/landscape";
import type { Suggestion } from "@draftgap/core/src/draft/suggestions";
import { Role } from "@draftgap/core/src/models/Role";
import {
    createLazy,
    suggestionPool,
    unavailableChampions,
    type SuggestionPoolInput,
} from "./suggestion-pool";

function suggestion(championKey: string, role: Role, total: number) {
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
        },
    } satisfies Suggestion;
}

const input = (
    overrides: Partial<SuggestionPoolInput> = {},
): SuggestionPoolInput => ({
    banned: new Set(),
    picked: [],
    replacing: undefined,
    owned: new Set(),
    favourites: undefined,
    ...overrides,
});

describe("unavailableChampions", () => {
    test("bans and picks of both teams, without the champion being replaced", () => {
        expect(
            unavailableChampions({
                banned: new Set(["ban"]),
                picked: ["ally", undefined, "enemy", "current"],
                replacing: "current",
            }),
        ).toEqual(new Set(["ban", "ally", "enemy"]));
    });
});

describe("suggestionPool", () => {
    const list = [
        suggestion("banned", Role.Top, 40),
        suggestion("picked", Role.Top, 30),
        suggestion("unowned", Role.Top, 20),
        suggestion("a", Role.Top, 10),
        suggestion("b", Role.Top, 0),
        suggestion("a", Role.Middle, 5),
    ];
    const keys = (pool: SuggestionPoolInput) =>
        list
            .filter(suggestionPool(pool))
            .map((s) => `${s.championKey}:${s.role}`);

    test("everything is in the pool when nothing is banned, picked or owned", () => {
        expect(keys(input())).toHaveLength(list.length);
    });

    test("banned, picked and unowned champions are out", () => {
        expect(
            keys(
                input({
                    banned: new Set(["banned"]),
                    picked: ["picked"],
                    owned: new Set(["a", "b", "banned", "picked"]),
                }),
            ),
        ).toEqual(["a:0", "b:0", "a:2"]);
    });

    test("the champion being replaced stays a candidate", () => {
        expect(
            keys(input({ picked: ["picked", "a"], replacing: "picked" })),
        ).toEqual(["banned:0", "picked:0", "unowned:0", "b:0"]);
    });

    test("with the favourites filter on, the pool is the favourite picks by role", () => {
        expect(
            keys(input({ favourites: new Set(["a:0", "b:0", "banned:0"]) })),
        ).toEqual(["banned:0", "a:0", "b:0"]);
        expect(keys(input({ favourites: new Set() }))).toEqual([]);
    });

    test("the verdict is about a champion that can be picked", () => {
        const all = describeSuggestions(list).byRole.get(Role.Top)!;
        expect(all.leader.championKey).toBe("banned");

        const landscape = describeSuggestions(list, {
            isEligible: suggestionPool(
                input({
                    banned: new Set(["banned"]),
                    picked: ["picked"],
                    owned: new Set(["a", "b"]),
                }),
            ),
        });
        const top = landscape.byRole.get(Role.Top)!;
        expect(top.candidates).toBe(2);
        expect(top.leader.championKey).toBe("a");
        expect(landscape.standings.has("banned:0")).toBe(false);
        expect(landscape.standings.has("unowned:0")).toBe(false);
        // Middle has a single candidate left: nothing to compare.
        expect(landscape.byRole.has(Role.Middle)).toBe(false);
    });
});

describe("createLazy", () => {
    test("computes on the first read and again only after an input changed", () => {
        let a = { value: 1 };
        let b = 2;
        let computed = 0;
        const read = createLazy(
            () => [a, b] as const,
            ([first, second]) => {
                computed++;
                return first.value + second;
            },
        );
        expect(computed).toBe(0);
        expect(read()).toBe(3);
        expect(read()).toBe(3);
        expect(computed).toBe(1);

        b = 5;
        expect(read()).toBe(6);
        expect(computed).toBe(2);

        // Inputs are compared by identity: an equal new object is a change,
        // a change inside the same object is not.
        a.value = 10;
        expect(read()).toBe(6);
        a = { value: 10 };
        expect(read()).toBe(15);
        expect(computed).toBe(3);
    });
});
