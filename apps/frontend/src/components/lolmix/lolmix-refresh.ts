import type {
    LolmixAnalyzeRequest,
    LolmixClientResult,
} from "../../api/lolmix-api";

// Keep showing the previous result while a new draft is fetched, but only for
// the same champion and lane, and only while a fetch can actually run. A
// disabled query (LoLMix unreachable, view not allowed) must not keep serving
// the old result as if it were updating.
export function lolmixPlaceholder(
    previous: LolmixClientResult | undefined,
    request: LolmixAnalyzeRequest | undefined,
    canFetch: boolean,
) {
    if (!canFetch || !previous || previous.status !== "success" || !request) {
        return undefined;
    }
    if (
        previous.data.champion_id !== request.my_champion_id ||
        previous.data.lane !== request.my_lane
    ) {
        return undefined;
    }
    return previous;
}

type BuildPickLike = { team: "ally" | "opponent"; index: number };
// A hover keeps its champion in championKey; it is not a locked enemy.
type PickLike = { championKey: string | undefined; hover?: boolean };

export function lockedEnemyCount(
    buildPick: BuildPickLike | undefined,
    allyTeam: readonly PickLike[],
    opponentTeam: readonly PickLike[],
) {
    if (!buildPick) return 0;
    const enemies = buildPick.team === "ally" ? opponentTeam : allyTeam;
    return enemies.filter(
        (pick) => !pick.hover && pick.championKey !== undefined,
    ).length;
}

// Locked enemies left out of the request because no role could be inferred.
export function lolmixDroppedEnemyCount(
    lockedEnemies: number,
    requestedEnemies: number,
) {
    return Math.max(0, lockedEnemies - requestedEnemies);
}

// The LoLMix query runs in Builds, and in any view for the local player's
// locked pick so the runes are ready when the user looks.
export function lolmixFetchAllowed(
    view: { type: "draft" | "analysis" | "builds" },
    localLockedPick: boolean,
) {
    return view.type === "builds" || localLockedPick;
}

export function lolmixIsUpdating(input: {
    canFetch: boolean;
    isPlaceholderData: boolean;
    isFetching: boolean;
    hasData: boolean;
}) {
    return (
        input.canFetch &&
        (input.isPlaceholderData || (input.isFetching && input.hasData))
    );
}
