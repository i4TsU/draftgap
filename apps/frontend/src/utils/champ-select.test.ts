/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { Role } from "@draftgap/core/src/models/Role";
import {
    autoSelectUpdatesView,
    lcuPositionToRole,
    lcuRoleFilterDefault,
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

describe("role filter default", () => {
    const myTeam = [
        { assignedPosition: "top" },
        { assignedPosition: "jungle" },
        { assignedPosition: "" },
        { assignedPosition: "bottom" },
        { assignedPosition: "utility" },
    ];

    test("uses the selected ally's assigned position", () => {
        expect(lcuRoleFilterDefault(myTeam, { team: "ally", index: 1 })).toBe(
            Role.Jungle,
        );
        expect(
            lcuRoleFilterDefault(myTeam, { team: "ally", index: 2 }),
        ).toBeUndefined();
        expect(
            lcuRoleFilterDefault(myTeam, { team: "ally", index: 9 }),
        ).toBeUndefined();
    });

    test("has no default for opponent or unselected slots", () => {
        expect(
            lcuRoleFilterDefault(myTeam, { team: "opponent", index: 1 }),
        ).toBeUndefined();
        expect(
            lcuRoleFilterDefault(myTeam, { team: undefined, index: 0 }),
        ).toBeUndefined();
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
