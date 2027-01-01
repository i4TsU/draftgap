/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type {
    LolmixAnalyzeRequest,
    LolmixAnalyzeResponse,
    LolmixClientResult,
} from "../../api/lolmix-api";
import {
    LolmixQueryValue,
    lockedEnemyCount,
    lolmixDroppedEnemyCount,
    lolmixFetchAllowed,
    lolmixIsUpdating,
    lolmixLockedTeam,
    lolmixPlaceholder,
    lolmixShownValue,
    lolmixStaleTime,
    sameLolmixLockedTeam,
} from "./lolmix-refresh";

const request: LolmixAnalyzeRequest = {
    my_champion_id: 157,
    my_lane: "middle",
    enemies: [{ champion_id: 122, lane: "top" }],
    tier: "all",
    patch: "30",
    top_n: 8,
    sections: ["rune_page"],
    use_cache: true,
    min_share: 0.01,
    item_path: {},
};

function success(
    championId = 157,
    lane: LolmixAnalyzeResponse["lane"] = "middle",
): Extract<LolmixClientResult, { status: "success" }> {
    return {
        status: "success",
        data: {
            schema_version: 1,
            champion_id: championId,
            champion_name: "Yasuo",
            lane,
            patch: "30",
            tier: "all",
            queue: 420,
            region: "all",
            top_n: 8,
            sections_requested: null,
            sections_returned: [],
            enemies: [],
            warnings: [],
            sections: [],
        },
    };
}

const held = (result: LolmixClientResult) => new LolmixQueryValue(result);

describe("LolmixQueryValue", () => {
    test("is no plain object, so that a Solid store neither walks nor wraps it", () => {
        // The store's own rule (isWrappable): no prototype, Object.prototype
        // or an array.
        const value = held(success());
        const prototype = Object.getPrototypeOf(value);
        expect(prototype).not.toBeNull();
        expect(prototype).not.toBe(Object.prototype);
        expect(Array.isArray(value)).toBe(false);
        expect(value.result).toEqual(success());
    });
});

describe("lolmixStaleTime", () => {
    test("keeps a complete answer for a request that comes back", () => {
        expect(lolmixStaleTime(held(success()))).toBeGreaterThan(60_000);
    });

    test("asks again after a failure and for an answer with a page missing", () => {
        expect(lolmixStaleTime(undefined)).toBe(0);
        expect(
            lolmixStaleTime(
                held({ status: "unexpected-error", message: "down" }),
            ),
        ).toBe(0);
        const partial = success();
        partial.data.warnings = [
            {
                slot: "jungle",
                error_type: "TimeoutError",
                enemy_name: "Kha'Zix",
                message: "late",
            },
        ];
        expect(lolmixStaleTime(held(partial))).toBe(0);
    });
});

describe("lolmixPlaceholder", () => {
    test("keeps the previous success for the same champion and lane", () => {
        const previous = held(success());
        expect(
            lolmixPlaceholder(
                previous,
                {
                    ...request,
                    enemies: [
                        ...request.enemies,
                        { champion_id: 64, lane: "jungle" },
                    ],
                },
                true,
            ),
        ).toBe(previous);
    });

    test("drops it for another champion or lane", () => {
        expect(
            lolmixPlaceholder(held(success(238)), request, true),
        ).toBeUndefined();
        expect(
            lolmixPlaceholder(held(success(157, "top")), request, true),
        ).toBeUndefined();
    });

    test("never keeps an error or a result without a request", () => {
        expect(
            lolmixPlaceholder(
                held({ status: "unavailable", message: "down" }),
                request,
                true,
            ),
        ).toBeUndefined();
        expect(lolmixPlaceholder(undefined, request, true)).toBeUndefined();
        expect(
            lolmixPlaceholder(held(success()), undefined, true),
        ).toBeUndefined();
    });

    test("never serves old data when no fetch can run", () => {
        // LoLMix unreachable or the view does not allow a fetch: the panel
        // must fall back to its unavailable/idle state, not a stale result.
        expect(
            lolmixPlaceholder(held(success()), request, false),
        ).toBeUndefined();
    });
});

describe("lolmixShownValue", () => {
    const failure = held({
        status: "unavailable",
        timedOut: true,
        message: "late",
    });
    const last = held(success());
    const base = {
        held: failure,
        last,
        isFetching: true,
        request,
        canFetch: true,
    };

    test("shows the last answer while a request that failed is made again", () => {
        expect(lolmixShownValue(base)).toBe(last);
    });

    test("shows the failure once it is settled, and when nothing fits", () => {
        expect(lolmixShownValue({ ...base, isFetching: false })).toBe(failure);
        expect(lolmixShownValue({ ...base, last: undefined })).toBe(failure);
        expect(lolmixShownValue({ ...base, last: held(success(238)) })).toBe(
            failure,
        );
        expect(lolmixShownValue({ ...base, canFetch: false })).toBe(failure);
    });

    test("an answer is shown as it is", () => {
        const answer = held(success());
        expect(lolmixShownValue({ ...base, held: answer })).toBe(answer);
        expect(lolmixShownValue({ ...base, held: undefined })).toBeUndefined();
    });
});

describe("lolmixIsUpdating", () => {
    const base = {
        canFetch: true,
        isPlaceholderData: false,
        isFetching: false,
        hasData: true,
    };

    test("reports a refresh only while a fetch can run", () => {
        expect(lolmixIsUpdating({ ...base, isPlaceholderData: true })).toBe(
            true,
        );
        expect(lolmixIsUpdating({ ...base, isFetching: true })).toBe(true);
        expect(lolmixIsUpdating(base)).toBe(false);
        expect(
            lolmixIsUpdating({ ...base, isFetching: true, hasData: false }),
        ).toBe(false);
    });

    test("is never updating when the query is disabled", () => {
        expect(
            lolmixIsUpdating({
                ...base,
                canFetch: false,
                isPlaceholderData: true,
                isFetching: true,
            }),
        ).toBe(false);
    });
});

describe("dropped enemies", () => {
    const locked = { championKey: "1" };
    const empty = { championKey: undefined };

    test("counts locked picks on the other team", () => {
        expect(
            lockedEnemyCount(
                { team: "ally", index: 0 },
                [locked, empty],
                [locked, locked, empty],
            ),
        ).toBe(2);
        expect(
            lockedEnemyCount(
                { team: "opponent", index: 0 },
                [locked, empty],
                [locked, locked],
            ),
        ).toBe(1);
        expect(lockedEnemyCount(undefined, [locked], [locked])).toBe(0);
    });

    test("does not count a hovered enemy as locked", () => {
        const hovered = { championKey: "2", hover: true };
        expect(
            lockedEnemyCount(
                { team: "ally", index: 0 },
                [locked],
                [locked, hovered, empty],
            ),
        ).toBe(1);
    });

    test("reports enemies left out of the request", () => {
        expect(lolmixDroppedEnemyCount(3, 2)).toBe(1);
        expect(lolmixDroppedEnemyCount(2, 2)).toBe(0);
        expect(lolmixDroppedEnemyCount(1, 2)).toBe(0);
    });
});

describe("lolmixLockedTeam", () => {
    const empty = { championKey: undefined, role: undefined, hover: false };
    const pick = (championKey: string, role?: string, hover = false) => ({
        championKey,
        role,
        hover,
    });

    test("keeps locked picks and empties hovers", () => {
        expect(
            lolmixLockedTeam(
                [pick("157", "middle"), pick("64", "jungle", true), empty],
                undefined,
            ),
        ).toEqual([pick("157", "middle"), empty, empty]);
    });

    test("empties a champion the client shows before its lock-in", () => {
        const team = [pick("122", "top"), pick("238")];
        expect(lolmixLockedTeam(team, [undefined, "238"])).toEqual([
            pick("122", "top"),
            empty,
        ]);
        // Another champion in that slot is no longer the one being chosen.
        expect(lolmixLockedTeam(team, [undefined, "64"])).toEqual(team);
        expect(lolmixLockedTeam(team, [])).toEqual(team);
    });

    test("stays the same team while a player clicks through champions", () => {
        const before = lolmixLockedTeam(
            [pick("122", "top"), pick("238")],
            [undefined, "238"],
        );
        const after = lolmixLockedTeam(
            [pick("122", "top"), pick("64")],
            [undefined, "64"],
        );
        expect(sameLolmixLockedTeam(before, after)).toBe(true);

        const locked = lolmixLockedTeam(
            [pick("122", "top"), pick("64")],
            [undefined, undefined],
        );
        expect(sameLolmixLockedTeam(after, locked)).toBe(false);
        expect(
            sameLolmixLockedTeam(locked, [pick("122", "middle"), pick("64")]),
        ).toBe(false);
    });

    test("leaves a champion that is not locked out of the enemy count", () => {
        const allies = lolmixLockedTeam([pick("157", "middle")], []);
        const enemies = lolmixLockedTeam(
            [pick("122", "top"), pick("238")],
            [undefined, "238"],
        );
        expect(
            lockedEnemyCount({ team: "ally", index: 0 }, allies, enemies),
        ).toBe(1);
    });
});

describe("lolmixFetchAllowed", () => {
    test("runs in Builds, or anywhere for the local locked pick", () => {
        expect(lolmixFetchAllowed({ type: "builds" }, false)).toBe(true);
        expect(lolmixFetchAllowed({ type: "draft" }, true)).toBe(true);
        expect(lolmixFetchAllowed({ type: "analysis" }, true)).toBe(true);
        expect(lolmixFetchAllowed({ type: "draft" }, false)).toBe(false);
        expect(lolmixFetchAllowed({ type: "analysis" }, false)).toBe(false);
    });
});
