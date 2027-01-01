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

/**
 * What the panel shows of a query. A failure is held like an answer, so when
 * its request is made again (the player chooses the same item once more) the
 * query has the old failure to show and keeps no placeholder. `last` is the
 * last good answer, which then stands in as it did the first time.
 */
export function lolmixShownValue(input: {
    held: LolmixQueryValue | undefined;
    last: LolmixQueryValue | undefined;
    isFetching: boolean;
    request: LolmixAnalyzeRequest | undefined;
    canFetch: boolean;
}) {
    const { held, last, isFetching, request, canFetch } = input;
    if (!held || !isFetching || held.result.status === "success") return held;
    return lolmixPlaceholder(last, request, canFetch) ?? held;
}

const ANSWER_FRESH_MS = 5 * 60_000;

/**
 * How long an answer is not asked for again when its request comes back: an
 * item the player chose is taken back, or the Builds tab is opened again. Such
 * an answer is there at once, and stays when LoLMix has stopped since. One with
 * a page missing is asked for again, and so is a failure.
 */
export function lolmixStaleTime(held: LolmixQueryValue | undefined) {
    const result = held?.result;
    return result?.status === "success" && result.data.warnings.length === 0
        ? ANSWER_FRESH_MS
        : 0;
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

type DraftPick<R> = {
    championKey: string | undefined;
    role: R | undefined;
    hover: boolean;
};

// A team as LoLMix may use it: locked picks only. A hover, and a champion the
// client shows while its player is still choosing (`unlocked`, by slot), leave
// an empty slot. The request and the roles guessed for it are built from this,
// so clicking through champions sends nothing; `sameLolmixLockedTeam` lets a
// memo keep its value while only hovers change.
export function lolmixLockedTeam<R>(
    team: readonly DraftPick<R>[],
    unlocked: readonly (string | undefined)[] | undefined,
): DraftPick<R>[] {
    return team.map((pick, index) => {
        const locked =
            pick.championKey !== undefined &&
            !pick.hover &&
            unlocked?.[index] !== pick.championKey;
        return {
            championKey: locked ? pick.championKey : undefined,
            role: locked ? pick.role : undefined,
            hover: false,
        };
    });
}

export function sameLolmixLockedTeam<R>(
    a: readonly DraftPick<R>[],
    b: readonly DraftPick<R>[],
) {
    return (
        a.length === b.length &&
        a.every(
            (pick, index) =>
                pick.championKey === b[index].championKey &&
                pick.role === b[index].role,
        )
    );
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
