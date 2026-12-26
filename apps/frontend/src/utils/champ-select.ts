import { Role } from "@draftgap/core/src/models/Role";
import type { Team } from "@draftgap/core/src/models/Team";

type DraftViewLike = { type: "draft" | "analysis" | "builds" };

const ROLE_BY_LCU_POSITION: Record<string, Role> = {
    top: Role.Top,
    jungle: Role.Jungle,
    middle: Role.Middle,
    bottom: Role.Bottom,
    utility: Role.Support,
};

export function lcuPositionToRole(position: string | undefined) {
    if (!position) return undefined;
    return ROLE_BY_LCU_POSITION[position.toLowerCase()];
}

// When the client advances the selected slot to the next ally pick, only the
// Draft view follows it. Other views (Builds, Draft Analysis) stay put.
export function autoSelectUpdatesView(view: DraftViewLike) {
    return view.type === "draft";
}

export function shouldOpenAnalysisOnDraftFinished(view: DraftViewLike) {
    return view.type === "draft";
}

// The draft cannot show a champion the dataset does not have (a new one), so
// the slot would keep the champion the player clicked before, and count as
// that pick. True when the slot has to be emptied. A champion put there by hand
// in place of the missing one is not the client's and stays.
export function isReplacedByUnknownChampion(input: {
    draftKey: string | undefined;
    previousClientKey: string | undefined;
    clientKeyKnown: boolean;
}) {
    return (
        !input.clientKeyKnown &&
        input.draftKey !== undefined &&
        input.draftKey === input.previousClientKey
    );
}

// The suggestions role filter during champ-select sync. Until the local
// player locks in, the table is for their own pick, so it shows their assigned
// position whichever slot is selected. Afterwards it follows the selected ally
// slot. Only ally slots carry an assigned position.
export function lcuRoleFilterDefault(input: {
    myTeam: readonly { cellId: number; assignedPosition: string }[];
    localPlayerCellId: number;
    localPickCompleted: boolean;
    selection: { team: Team | undefined; index: number };
}) {
    if (!input.localPickCompleted) {
        const local = input.myTeam.find(
            (player) => player.cellId === input.localPlayerCellId,
        );
        return lcuPositionToRole(local?.assignedPosition);
    }
    if (input.selection.team !== "ally") return undefined;
    return lcuPositionToRole(
        input.myTeam[input.selection.index]?.assignedPosition,
    );
}

// A manual role choice only counts while the filter still shows it. If
// something else changed the filter (a role was filled and cleared), the
// champ-select default applies again.
export function isRoleFilterUserChoiceActive(
    choice: { role: Role | undefined } | undefined,
    current: Role | undefined,
) {
    return choice !== undefined && choice.role === current;
}

// When champ-select sync ends, an automatic filter is cleared; a manual one
// stays.
export function roleFilterAfterChampSelectEnd(input: {
    userChosen: boolean;
    current: Role | undefined;
}) {
    return input.userChosen ? input.current : undefined;
}

export function roleFilterAfterReset(input: {
    lcuActive: boolean;
    userChosen: boolean;
    current: Role | undefined;
    lcuDefault: Role | undefined;
}) {
    if (!input.lcuActive) return undefined;
    if (input.userChosen) return input.current;
    return input.lcuDefault;
}
