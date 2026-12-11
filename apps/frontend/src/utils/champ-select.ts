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

// The suggestions role filter for the selected slot, taken from the
// champ-select session. Only ally slots carry an assigned position.
export function lcuRoleFilterDefault(
    myTeam: readonly { assignedPosition: string }[],
    selection: { team: Team | undefined; index: number },
) {
    if (selection.team !== "ally") return undefined;
    return lcuPositionToRole(myTeam[selection.index]?.assignedPosition);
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
