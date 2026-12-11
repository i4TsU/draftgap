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
    shouldAutoOpenBuilds,
    shouldAutoSelectLocalBuildPick,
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

describe("shouldAutoOpenBuilds", () => {
    const base = {
        enabled: true,
        previousStage: "drafting" as const,
        stage: "locked" as const,
        alreadyOpened: false,
    };

    test("opens on the transition to locked", () => {
        expect(shouldAutoOpenBuilds(base)).toBe(true);
        expect(
            shouldAutoOpenBuilds({ ...base, previousStage: undefined }),
        ).toBe(true);
    });

    test("never re-opens and respects the switch", () => {
        expect(shouldAutoOpenBuilds({ ...base, alreadyOpened: true })).toBe(
            false,
        );
        expect(shouldAutoOpenBuilds({ ...base, previousStage: "locked" })).toBe(
            false,
        );
        expect(shouldAutoOpenBuilds({ ...base, stage: "drafting" })).toBe(
            false,
        );
        expect(shouldAutoOpenBuilds({ ...base, enabled: false })).toBe(false);
    });
});

describe("local build pick", () => {
    const base = {
        localPickCompleted: true,
        localAllyIndex: 2,
        currentBuildPick: undefined,
        alreadyAutoSelected: false,
    };

    test("auto-selects the local pick once it is locked", () => {
        expect(shouldAutoSelectLocalBuildPick(base)).toBe(true);
        expect(
            shouldAutoSelectLocalBuildPick({
                ...base,
                currentBuildPick: { team: "ally", index: 2 },
            }),
        ).toBe(true);
    });

    test("does not auto-select before lock-in or twice", () => {
        expect(
            shouldAutoSelectLocalBuildPick({
                ...base,
                localPickCompleted: false,
            }),
        ).toBe(false);
        expect(
            shouldAutoSelectLocalBuildPick({
                ...base,
                localAllyIndex: undefined,
            }),
        ).toBe(false);
        expect(
            shouldAutoSelectLocalBuildPick({
                ...base,
                alreadyAutoSelected: true,
            }),
        ).toBe(false);
    });

    test("a manual choice of another champion wins", () => {
        expect(
            shouldAutoSelectLocalBuildPick({
                ...base,
                currentBuildPick: { team: "opponent", index: 2 },
            }),
        ).toBe(false);
        expect(
            shouldAutoSelectLocalBuildPick({
                ...base,
                currentBuildPick: { team: "ally", index: 0 },
            }),
        ).toBe(false);
    });

    test("recognises the local locked build pick", () => {
        const input = {
            buildPick: { team: "ally" as const, index: 2 },
            localAllyIndex: 2,
            localPickCompleted: true,
        };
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
});
