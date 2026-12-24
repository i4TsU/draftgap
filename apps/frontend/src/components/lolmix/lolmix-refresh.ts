import type {
    LolmixAnalyzeRequest,
    LolmixClientResult,
} from "../../api/lolmix-api";

// What the LoLMix query holds. solid-query keeps a query's value in a Solid
// store, and a store walks every plain object it is given, on each change of
// the query's options (every switch to the Builds tab), and hands out tracking
// proxies for all of it. A response is some hundred kilobytes and is only ever
// replaced as a whole, so both are pure cost. An instance of a class is left
// alone.
export class LolmixQueryValue {
    constructor(readonly result: LolmixClientResult) {}
}

// Keep showing the previous result while a new draft is fetched, but only for
// the same champion and lane, and only while a fetch can actually run. A
// disabled query (LoLMix unreachable, view not allowed) must not keep serving
// the old result as if it were updating.
export function lolmixPlaceholder(
    previous: LolmixQueryValue | undefined,
    request: LolmixAnalyzeRequest | undefined,
    canFetch: boolean,
) {
    const result = previous?.result;
    if (!canFetch || result?.status !== "success" || !request) {
        return undefined;
    }
    if (
        result.data.champion_id !== request.my_champion_id ||
        result.data.lane !== request.my_lane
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
