import type {
    LolChampSelectChampSelectAction,
    LolChampSelectChampSelectPlayerSelection,
    LolChampSelectChampSelectTimer,
} from "../../types/Lcu";

// Switch to Builds once when the local player locks in. Set to false to keep
// the current view and only pre-select the local player's champion.
export const LOLMIX_AUTO_OPEN_BUILDS_ON_LOCK = true;

export type GameStage = "drafting" | "locked" | "game" | "idle";

export type LcuClientState =
    | "NotFound"
    | "MainMenu"
    | "InChampSelect"
    | "Disabled";

export type ChampSelectSnapshot = {
    localPlayerCellId: number;
    myTeam: readonly Pick<
        LolChampSelectChampSelectPlayerSelection,
        "cellId" | "championId" | "spell1Id" | "spell2Id" | "assignedPosition"
    >[];
    actions: readonly (readonly Pick<
        LolChampSelectChampSelectAction,
        "actorCellId" | "completed" | "type"
    >[])[];
    timer: Pick<
        LolChampSelectChampSelectTimer,
        "phase" | "adjustedTimeLeftInPhase" | "isInfinite"
    >;
};

export type GameStageOverride = {
    stage: GameStage;
    // The automatic stage when the override was chosen. The override lapses as
    // soon as the automatic stage moves on.
    autoStage: GameStage;
};

// Timer phases after every pick is locked. A session that ends in any other
// phase (including unknown ones) is treated as a dodge.
const GAME_STARTING_TIMER_PHASES = new Set(["FINALIZATION", "GAME_STARTING"]);

export function localPlayerAllyIndex(
    session: Pick<ChampSelectSnapshot, "localPlayerCellId" | "myTeam">,
) {
    const index = session.myTeam.findIndex(
        (selection) => selection.cellId === session.localPlayerCellId,
    );
    return index >= 0 ? index : undefined;
}

export function isLocalPickCompleted(
    session: Pick<ChampSelectSnapshot, "localPlayerCellId" | "actions">,
) {
    return session.actions.some((turn) =>
        turn.some(
            (action) =>
                action.type === "pick" &&
                action.actorCellId === session.localPlayerCellId &&
                action.completed,
        ),
    );
}

export function localSummonerSpells(
    session: Pick<ChampSelectSnapshot, "localPlayerCellId" | "myTeam">,
) {
    const index = localPlayerAllyIndex(session);
    if (index === undefined) return undefined;

    const { spell1Id, spell2Id } = session.myTeam[index];
    if (!spell1Id || !spell2Id) return undefined;
    return [spell1Id, spell2Id] as const;
}

export function champSelectSecondsLeft(
    timer: ChampSelectSnapshot["timer"],
    elapsedMs = 0,
) {
    if (timer.isInfinite || !timer.phase) return undefined;
    return Math.max(
        0,
        Math.ceil((timer.adjustedTimeLeftInPhase - elapsedMs) / 1000),
    );
}

export function deriveAutoGameStage(input: {
    clientState: LcuClientState;
    // In champ select: the current session. Otherwise: the last session seen,
    // or undefined when none was seen since the app started.
    session: ChampSelectSnapshot | undefined;
}): GameStage {
    const { clientState, session } = input;
    if (!session) return "idle";

    if (clientState === "InChampSelect") {
        return isLocalPickCompleted(session) ||
            GAME_STARTING_TIMER_PHASES.has(session.timer.phase)
            ? "locked"
            : "drafting";
    }

    if (clientState === "MainMenu" || clientState === "NotFound") {
        // Without a gameflow signal, a session that ended after every pick
        // was locked is assumed to have started the game. "NotFound" covers
        // League's "close client during game" setting, where the client
        // exits when the game starts.
        return GAME_STARTING_TIMER_PHASES.has(session.timer.phase) &&
            isLocalPickCompleted(session)
            ? "game"
            : "idle";
    }

    return "idle";
}

export function resolveGameStage(
    autoStage: GameStage,
    override: GameStageOverride | undefined,
) {
    return override && override.autoStage === autoStage
        ? override.stage
        : autoStage;
}

export function pruneGameStageOverride(
    autoStage: GameStage,
    override: GameStageOverride | undefined,
) {
    return override && override.autoStage === autoStage ? override : undefined;
}

type BuildPickLike = { team: "ally" | "opponent"; index: number };

export type LocalLockInState = {
    // Nothing happens until all of these hold. Until then the plan stays
    // pending, so a late champion (dataset still loading, app opened after
    // lock-in) is picked up on a later run.
    champSelectActive: boolean;
    localPickCompleted: boolean;
    localAllyIndex: number | undefined;
    localChampionKnown: boolean;
    currentBuildPick: BuildPickLike | undefined;
    autoSelectDone: boolean;
    autoOpenDone: boolean;
    autoOpenEnabled: boolean;
};

export function planLocalLockIn(input: LocalLockInState) {
    const idle = { selectBuildPick: false, openBuilds: false, done: false };
    if (
        !input.champSelectActive ||
        !input.localPickCompleted ||
        input.localAllyIndex === undefined ||
        !input.localChampionKnown
    ) {
        return idle;
    }

    const localPick = { team: "ally" as const, index: input.localAllyIndex };
    // A champion the user opened manually during this champ select wins.
    const selectBuildPick =
        !input.autoSelectDone &&
        (input.currentBuildPick === undefined ||
            isSameBuildPick(input.currentBuildPick, localPick));
    const buildPickAfter = selectBuildPick ? localPick : input.currentBuildPick;
    const openBuilds =
        input.autoOpenEnabled &&
        !input.autoOpenDone &&
        buildPickAfter !== undefined;

    // `done` marks both one-time actions as settled for this champ select,
    // whether they ran or were skipped because of a manual choice.
    return { selectBuildPick, openBuilds, done: true };
}

export function isLocalLockedBuildPick(input: {
    champSelectActive: boolean;
    buildPick: BuildPickLike | undefined;
    localAllyIndex: number | undefined;
    localPickCompleted: boolean;
}) {
    // The session store keeps the last session after champ select ends, so
    // the local pick only counts while champ select is active.
    return (
        input.champSelectActive &&
        input.localPickCompleted &&
        input.localAllyIndex !== undefined &&
        input.buildPick !== undefined &&
        isSameBuildPick(input.buildPick, {
            team: "ally",
            index: input.localAllyIndex,
        })
    );
}

function isSameBuildPick(left: BuildPickLike, right: BuildPickLike) {
    return left.team === right.team && left.index === right.index;
}
