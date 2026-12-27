/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { Role } from "@draftgap/core/src/models/Role";
import {
    autoSelectUpdatesView,
    clientHoverKey,
    isReplacedByUnknownChampion,
    lcuPositionToRole,
    isRoleFilterUserChoiceActive,
    lcuRoleFilterDefault,
    roleFilterAfterChampSelectEnd,
    roleFilterAfterReset,
    shouldOpenAnalysisOnDraftFinished,
} from "./champ-select";

describe("lcuPositionToRole", () => {
    test("maps the client's assigned positions", () => {
        expect(lcuPositionToRole("top")).toBe(Role.Top);
        expect(lcuPositionToRole("jungle")).toBe(Role.Jungle);
        expect(lcuPositionToRole("middle")).toBe(Role.Middle);
        expect(lcuPositionToRole("bottom")).toBe(Role.Bottom);
        expect(lcuPositionToRole("utility")).toBe(Role.Support);
        expect(lcuPositionToRole("UTILITY")).toBe(Role.Support);
    });

    test("is undefined for blind pick or unknown positions", () => {
        expect(lcuPositionToRole("")).toBeUndefined();
        expect(lcuPositionToRole(undefined)).toBeUndefined();
        expect(lcuPositionToRole("fill")).toBeUndefined();
    });
});

describe("view changes driven by the draft", () => {
    test("only the Draft view follows the auto-selected slot", () => {
        expect(autoSelectUpdatesView({ type: "draft" })).toBe(true);
        expect(autoSelectUpdatesView({ type: "builds" })).toBe(false);
        expect(autoSelectUpdatesView({ type: "analysis" })).toBe(false);
    });

    test("a finished draft opens Analysis only from the Draft view", () => {
        expect(shouldOpenAnalysisOnDraftFinished({ type: "draft" })).toBe(true);
        expect(shouldOpenAnalysisOnDraftFinished({ type: "builds" })).toBe(
            false,
        );
    });
});

describe("isReplacedByUnknownChampion", () => {
    const clicked = {
        draftKey: "157",
        draftKeyIsHover: false,
        previousClientKey: "157",
        clientKeyKnown: false,
    };

    test("empties a slot whose player moved on to a champion the dataset lacks", () => {
        expect(isReplacedByUnknownChampion(clicked)).toBe(true);
        // A champion the draft can show replaces the old one by itself.
        expect(
            isReplacedByUnknownChampion({ ...clicked, clientKeyKnown: true }),
        ).toBe(false);
    });

    test("empties a slot whose player hovered a champion and then clicked one the dataset lacks", () => {
        // The client had no clicked champion before.
        const hovered = {
            ...clicked,
            draftKeyIsHover: true,
            previousClientKey: "0",
        };
        expect(isReplacedByUnknownChampion(hovered)).toBe(true);
        expect(
            isReplacedByUnknownChampion({ ...hovered, clientKeyKnown: true }),
        ).toBe(false);
    });

    test("leaves an empty slot and a stand-in chosen by hand alone", () => {
        expect(
            isReplacedByUnknownChampion({ ...clicked, draftKey: undefined }),
        ).toBe(false);
        expect(
            isReplacedByUnknownChampion({
                ...clicked,
                draftKey: "238",
                previousClientKey: "950",
            }),
        ).toBe(false);
    });
});

describe("clientHoverKey", () => {
    const teammate = {
        pickIntent: 86,
        isLocalPlayer: false,
        isKnown: (championKey: string) => championKey === "86",
    };

    test("is the champion a teammate wants to pick", () => {
        expect(clientHoverKey(teammate)).toBe("86");
        expect(clientHoverKey({ ...teammate, pickIntent: 0 })).toBeUndefined();
        expect(
            clientHoverKey({ ...teammate, isLocalPlayer: true }),
        ).toBeUndefined();
    });

    test("is nothing for a champion the dataset lacks, so the hover before it ends", () => {
        expect(
            clientHoverKey({ ...teammate, pickIntent: 999 }),
        ).toBeUndefined();
    });
});

describe("role filter default", () => {
    // Local player is the support (cell 4).
    const myTeam = [
        { cellId: 0, assignedPosition: "top" },
        { cellId: 1, assignedPosition: "jungle" },
        { cellId: 2, assignedPosition: "" },
        { cellId: 3, assignedPosition: "bottom" },
        { cellId: 4, assignedPosition: "utility" },
    ];
    const base = { myTeam, localPlayerCellId: 4 };

    test("before lock-in, uses the local player's position whatever is selected", () => {
        for (const selection of [
            { team: "ally" as const, index: 0 },
            { team: "ally" as const, index: 4 },
            { team: "opponent" as const, index: 1 },
            { team: undefined, index: 0 },
        ]) {
            expect(
                lcuRoleFilterDefault({
                    ...base,
                    localPickCompleted: false,
                    selection,
                }),
            ).toBe(Role.Support);
        }
        expect(
            lcuRoleFilterDefault({
                ...base,
                localPlayerCellId: 2,
                localPickCompleted: false,
                selection: { team: "ally", index: 0 },
            }),
        ).toBeUndefined();
    });

    test("after lock-in, uses the selected ally's position", () => {
        const after = { ...base, localPickCompleted: true };
        expect(
            lcuRoleFilterDefault({
                ...after,
                selection: { team: "ally", index: 1 },
            }),
        ).toBe(Role.Jungle);
        expect(
            lcuRoleFilterDefault({
                ...after,
                selection: { team: "ally", index: 2 },
            }),
        ).toBeUndefined();
        expect(
            lcuRoleFilterDefault({
                ...after,
                selection: { team: "ally", index: 9 },
            }),
        ).toBeUndefined();
        expect(
            lcuRoleFilterDefault({
                ...after,
                selection: { team: "opponent", index: 1 },
            }),
        ).toBeUndefined();
    });

    test("a manual choice stops counting once something else changes the filter", () => {
        expect(
            isRoleFilterUserChoiceActive({ role: Role.Jungle }, Role.Jungle),
        ).toBe(true);
        // The jungler locked and the filled role was cleared automatically.
        expect(
            isRoleFilterUserChoiceActive({ role: Role.Jungle }, undefined),
        ).toBe(false);
        // Clearing the filter by hand is itself a choice that sticks.
        expect(
            isRoleFilterUserChoiceActive({ role: undefined }, undefined),
        ).toBe(true);
        expect(isRoleFilterUserChoiceActive(undefined, Role.Top)).toBe(false);
    });

    test("ending champ select clears an automatic filter but keeps a manual one", () => {
        expect(
            roleFilterAfterChampSelectEnd({
                userChosen: false,
                current: Role.Middle,
            }),
        ).toBeUndefined();
        expect(
            roleFilterAfterChampSelectEnd({
                userChosen: true,
                current: Role.Middle,
            }),
        ).toBe(Role.Middle);
    });

    test("reset clears the filter outside champ-select sync", () => {
        expect(
            roleFilterAfterReset({
                lcuActive: false,
                userChosen: true,
                current: Role.Top,
                lcuDefault: Role.Middle,
            }),
        ).toBeUndefined();
    });

    test("reset applies the LCU role unless the user chose one", () => {
        expect(
            roleFilterAfterReset({
                lcuActive: true,
                userChosen: false,
                current: Role.Top,
                lcuDefault: Role.Middle,
            }),
        ).toBe(Role.Middle);
        expect(
            roleFilterAfterReset({
                lcuActive: true,
                userChosen: true,
                current: Role.Top,
                lcuDefault: Role.Middle,
            }),
        ).toBe(Role.Top);
        expect(
            roleFilterAfterReset({
                lcuActive: true,
                userChosen: true,
                current: undefined,
                lcuDefault: Role.Middle,
            }),
        ).toBeUndefined();
    });
});
