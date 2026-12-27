/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import {
    champSelectSecondsLeft,
    deriveAutoGameStage,
    isLocalLockedBuildPick,
    isLocalPickCompleted,
    localPlayerAllyIndex,
    localSummonerSpells,
    pruneGameStageOverride,
    resolveGameStage,
    planLocalLockIn,
    sameUnlockedClientPicks,
    unlockedClientPicks,
    unlockedPicksStillInDraft,
    type ChampSelectSnapshot,
} from "./lolmix-stage";

const LOCAL_CELL = 2;

function session(
    overrides: {
        phase?: string;
        localPick?: "none" | "in-progress" | "completed";
        localPlayerCellId?: number;
        timeLeftMs?: number;
        isInfinite?: boolean;
    } = {},
): ChampSelectSnapshot {
    const localPick = overrides.localPick ?? "none";
    return {
        localPlayerCellId: overrides.localPlayerCellId ?? LOCAL_CELL,
        myTeam: [0, 1, 2, 3, 4].map((cellId) => ({
            cellId,
            championId: cellId === LOCAL_CELL && localPick !== "none" ? 157 : 0,
            spell1Id: cellId === LOCAL_CELL ? 4 : 0,
            spell2Id: cellId === LOCAL_CELL ? 14 : 0,
            assignedPosition: "",
        })),
        actions: [
            [{ actorCellId: LOCAL_CELL, completed: true, type: "ban" }],
            [{ actorCellId: 0, completed: true, type: "pick" }],
            [
                {
                    actorCellId: LOCAL_CELL,
                    completed: localPick === "completed",
                    type: "pick",
                },
            ],
        ],
        timer: {
            phase: overrides.phase ?? "BAN_PICK",
            adjustedTimeLeftInPhase: overrides.timeLeftMs ?? 27_400,
            isInfinite: overrides.isInfinite ?? false,
        },
    };
}

describe("local player helpers", () => {
    test("maps localPlayerCellId to the ally index", () => {
        expect(localPlayerAllyIndex(session())).toBe(2);
        expect(
            localPlayerAllyIndex(session({ localPlayerCellId: 7 })),
        ).toBeUndefined();
    });

    test("detects a completed local pick action, not a hover or ban", () => {
        expect(isLocalPickCompleted(session())).toBe(false);
        expect(
            isLocalPickCompleted(session({ localPick: "in-progress" })),
        ).toBe(false);
        expect(isLocalPickCompleted(session({ localPick: "completed" }))).toBe(
            true,
        );
    });

    test("a champion clicked on a player's turn is unlocked until the pick action completes", () => {
        const pick = (actorCellId: number, completed: boolean) => ({
            actorCellId,
            completed,
            type: "pick",
        });
        const draft = {
            myTeam: [
                { cellId: 0, championId: 157 },
                { cellId: 1, championId: 64 },
                { cellId: 2, championId: 0 },
            ],
            theirTeam: [
                { cellId: 5, championId: 122 },
                { cellId: 6, championId: 238 },
            ],
            actions: [
                [{ actorCellId: 1, completed: true, type: "ban" }],
                [pick(0, true)],
                [pick(5, true), pick(6, false)],
                [pick(1, false), pick(2, false)],
            ],
        };
        expect(unlockedClientPicks(draft)).toEqual({
            ally: [undefined, "64", undefined],
            opponent: [undefined, "238"],
        });
    });

    test("a cell without a pick action has nothing left to lock", () => {
        expect(
            unlockedClientPicks({
                myTeam: [{ cellId: 0, championId: 157 }],
                theirTeam: [{ cellId: 5, championId: 122 }],
                actions: [[{ actorCellId: 0, completed: false, type: "ban" }]],
            }),
        ).toEqual({ ally: [undefined], opponent: [undefined] });
    });

    test("a pick that was never locked stays unlocked until its slot changes", () => {
        const slots = (...keys: (string | undefined)[]) =>
            keys.map((championKey) => ({ championKey }));
        const atTheEnd = {
            ally: [undefined, "64"],
            opponent: ["238", "122"],
        };
        const kept = unlockedPicksStillInDraft(atTheEnd, {
            ally: slots("157", "64"),
            opponent: slots("238", "122"),
        });
        expect(kept).toEqual(atTheEnd);

        // One slot cleared by hand, one given another champion.
        const changed = unlockedPicksStillInDraft(kept, {
            ally: slots("157", undefined),
            opponent: slots("11", "122"),
        });
        expect(changed).toEqual({
            ally: [undefined, undefined],
            opponent: [undefined, "122"],
        });
        // The same champion put back by hand is a choice, not the old click.
        expect(
            unlockedPicksStillInDraft(changed, {
                ally: slots("157", "64"),
                opponent: slots("238", "122"),
            }),
        ).toEqual(changed);
    });

    test("compares unlocked picks by value", () => {
        const a = { ally: [undefined, "64"], opponent: ["238"] };
        expect(
            sameUnlockedClientPicks(a, {
                ally: [undefined, "64"],
                opponent: ["238"],
            }),
        ).toBe(true);
        expect(
            sameUnlockedClientPicks(a, {
                ally: [undefined, "64"],
                opponent: ["122"],
            }),
        ).toBe(false);
        expect(
            sameUnlockedClientPicks(a, {
                ally: [undefined],
                opponent: ["238"],
            }),
        ).toBe(false);
    });

    test("reads the local summoner spells", () => {
        expect(localSummonerSpells(session())).toEqual([4, 14]);
        expect(
            localSummonerSpells(session({ localPlayerCellId: 7 })),
        ).toBeUndefined();
    });

    test("rounds the time left up to whole seconds", () => {
        expect(champSelectSecondsLeft(session().timer)).toBe(28);
        expect(champSelectSecondsLeft(session().timer, 27_000)).toBe(1);
        expect(champSelectSecondsLeft(session().timer, 60_000)).toBe(0);
        expect(
            champSelectSecondsLeft(session({ isInfinite: true }).timer),
        ).toBeUndefined();
        expect(
            champSelectSecondsLeft(session({ phase: "" }).timer),
        ).toBeUndefined();
    });
});

describe("deriveAutoGameStage", () => {
    test("is drafting until the local pick action completes", () => {
        expect(
            deriveAutoGameStage({
                clientState: "InChampSelect",
                session: session(),
            }),
        ).toBe("drafting");
        expect(
            deriveAutoGameStage({
                clientState: "InChampSelect",
                session: session({ localPick: "in-progress" }),
            }),
        ).toBe("drafting");
    });

    test("is locked after the local lock-in or in finalization", () => {
        expect(
            deriveAutoGameStage({
                clientState: "InChampSelect",
                session: session({ localPick: "completed" }),
            }),
        ).toBe("locked");
        expect(
            deriveAutoGameStage({
                clientState: "InChampSelect",
                session: session({ phase: "FINALIZATION" }),
            }),
        ).toBe("locked");
    });

    test("is game when the session ended after finalization", () => {
        for (const phase of ["FINALIZATION", "GAME_STARTING"]) {
            expect(
                deriveAutoGameStage({
                    clientState: "MainMenu",
                    session: session({ phase, localPick: "completed" }),
                }),
            ).toBe("game");
        }
    });

    test("treats a session ending in any other phase as a dodge", () => {
        for (const phase of ["PLANNING", "BAN_PICK", "SOMETHING_NEW", ""]) {
            expect(
                deriveAutoGameStage({
                    clientState: "MainMenu",
                    session: session({ phase, localPick: "completed" }),
                }),
            ).toBe("idle");
        }
        expect(
            deriveAutoGameStage({
                clientState: "MainMenu",
                session: session({ phase: "FINALIZATION" }),
            }),
        ).toBe("idle");
    });

    test("is idle without a client or a session", () => {
        expect(
            deriveAutoGameStage({
                clientState: "MainMenu",
                session: undefined,
            }),
        ).toBe("idle");
        for (const clientState of ["NotFound", "Disabled"] as const) {
            expect(
                deriveAutoGameStage({
                    clientState,
                    session: session({
                        phase: "FINALIZATION",
                        localPick: "completed",
                    }),
                }),
            ).toBe("idle");
        }
    });
});

describe("stage override", () => {
    test("applies while the automatic stage is unchanged", () => {
        const override = {
            stage: "game" as const,
            autoStage: "locked" as const,
        };
        expect(resolveGameStage("locked", override)).toBe("game");
        expect(pruneGameStageOverride("locked", override)).toBe(override);
    });

    test("lapses when the automatic stage moves on", () => {
        const override = {
            stage: "game" as const,
            autoStage: "locked" as const,
        };
        expect(resolveGameStage("idle", override)).toBe("idle");
        expect(pruneGameStageOverride("idle", override)).toBeUndefined();
        expect(resolveGameStage("drafting", undefined)).toBe("drafting");
    });
});

describe("planLocalLockIn", () => {
    const base = {
        champSelectActive: true,
        localPickCompleted: true,
        localAllyIndex: 2,
        localChampionKnown: true,
        currentBuildPick: undefined,
        autoSelectDone: false,
        autoOpenDone: false,
        autoOpenEnabled: true,
    };

    test("selects the local pick and opens Builds once it is locked", () => {
        expect(planLocalLockIn(base)).toEqual({
            selectBuildPick: true,
            openBuilds: true,
            done: true,
        });
        // App opened after lock-in: no drafting stage was ever observed, the
        // first run with a locked pick still acts.
        expect(
            planLocalLockIn({
                ...base,
                currentBuildPick: { team: "ally", index: 2 },
            }),
        ).toEqual({ selectBuildPick: true, openBuilds: true, done: true });
    });

    test("stays pending until the champion is in the draft", () => {
        const pending = {
            selectBuildPick: false,
            openBuilds: false,
            done: false,
        };
        // Dataset still loading, so the pick has not landed yet.
        expect(planLocalLockIn({ ...base, localChampionKnown: false })).toEqual(
            pending,
        );
        expect(planLocalLockIn({ ...base, localPickCompleted: false })).toEqual(
            pending,
        );
        expect(planLocalLockIn({ ...base, localAllyIndex: undefined })).toEqual(
            pending,
        );
        expect(planLocalLockIn({ ...base, champSelectActive: false })).toEqual(
            pending,
        );
        // Once the champion arrives the same inputs act.
        expect(planLocalLockIn(base).done).toBe(true);
    });

    test("acts only once per champ select", () => {
        expect(
            planLocalLockIn({
                ...base,
                autoSelectDone: true,
                autoOpenDone: true,
            }),
        ).toEqual({ selectBuildPick: false, openBuilds: false, done: true });
    });

    test("a manual choice of another champion wins but still opens Builds", () => {
        expect(
            planLocalLockIn({
                ...base,
                currentBuildPick: { team: "opponent", index: 2 },
            }),
        ).toEqual({ selectBuildPick: false, openBuilds: true, done: true });
        expect(
            planLocalLockIn({
                ...base,
                currentBuildPick: { team: "ally", index: 0 },
            }).selectBuildPick,
        ).toBe(false);
    });

    test("respects the auto-open switch", () => {
        expect(planLocalLockIn({ ...base, autoOpenEnabled: false })).toEqual({
            selectBuildPick: true,
            openBuilds: false,
            done: true,
        });
    });
});

describe("isLocalLockedBuildPick", () => {
    const input = {
        champSelectActive: true,
        buildPick: { team: "ally" as const, index: 2 },
        localAllyIndex: 2,
        localPickCompleted: true,
    };

    test("recognises the local locked pick during champ select", () => {
        expect(isLocalLockedBuildPick(input)).toBe(true);
        expect(
            isLocalLockedBuildPick({ ...input, localPickCompleted: false }),
        ).toBe(false);
        expect(
            isLocalLockedBuildPick({
                ...input,
                buildPick: { team: "opponent", index: 2 },
            }),
        ).toBe(false);
        expect(isLocalLockedBuildPick({ ...input, buildPick: undefined })).toBe(
            false,
        );
    });

    test("does not count the retained session after champ select ends", () => {
        expect(
            isLocalLockedBuildPick({ ...input, champSelectActive: false }),
        ).toBe(false);
    });
});
