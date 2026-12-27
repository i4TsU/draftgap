/*
What the draft table says about a suggestion list besides its win rates:
which rows are in contention, how a row's edge over its role's field splits
and what qualifies a row. All of it is read from packages/core/src/draft
(landscape.ts, suggestions.ts). This module only turns it into words and
sizes; DraftTableCells.tsx draws them.

Rules for everything a player reads here:

- The leader is a named champion and never means "the first row": the risk
  level, pinned favourites and a user sort all change the order of the table.
- The numbers describe how players' games went. Texts say what the numbers
  show ("well ahead on these numbers"), never that a pick is the right one.
- The probability behind a standing is never shown. Edges are shown as
  percentage points of win rate, the unit of the win rate column.
- Nothing is said when there is nothing to say: a row without a warning has
  no marker.
*/
import type {
    RoleLandscape,
    SuggestionStanding,
    SuggestionVerdict,
} from "@draftgap/core/src/draft/landscape";
import type {
    SuggestionEvidence,
    ThinTerm,
} from "@draftgap/core/src/draft/suggestions";
import { Role } from "@draftgap/core/src/models/Role";
import { ratingToWinrate } from "@draftgap/core/src/rating/ratings";

export const ROLE_WORD: Record<Role, string> = {
    [Role.Top]: "top",
    [Role.Jungle]: "jungle",
    [Role.Middle]: "mid",
    [Role.Bottom]: "bot",
    [Role.Support]: "support",
};

// A rating difference as percentage points of win rate in an even game.
export function ratingToPoints(rating: number) {
    return (ratingToWinrate(rating) - 0.5) * 100;
}

// "+1.3", "−0.4", "0.0": one decimal, as far as the estimates go.
export function formatPoints(rating: number) {
    const points = Math.round(ratingToPoints(rating) * 10) / 10;
    if (points === 0) return "0.0";
    return `${points > 0 ? "+" : "−"}${Math.abs(points).toFixed(1)}`;
}

function formatGames(games: number) {
    return Math.round(games).toLocaleString("en-US");
}

// A row's edge over its role's field

// The size at which an edge bar is full, in rating (about 4.3 points of win
// rate). On the hosted dataset dated 2026-12-21 the terms of the named
// contenders reach about 4 points of own win rate and 5 of matchups at the
// last pick; a longer bar is cut off.
export const EDGE_BAR_FULL_RATING = 30;

export type EdgeTerm = {
    key: "own" | "matchups" | "duos";
    label: string;
    rating: number;
    // -1 to 1: the bar's length and side.
    fraction: number;
};

// In the order the Draft Analysis tab uses: champion, matchups, duos.
export function edgeTerms(standing: SuggestionStanding): EdgeTerm[] {
    const term = (
        key: EdgeTerm["key"],
        label: string,
        rating: number,
    ): EdgeTerm => ({
        key,
        label,
        rating,
        fraction: Math.max(-1, Math.min(1, rating / EDGE_BAR_FULL_RATING)),
    });
    return [
        term("own", "Own win rate", standing.edge.champion),
        term("matchups", "Matchups with enemies", standing.edge.matchup),
        term("duos", "Duos with allies", standing.edge.duo),
    ];
}

export function edgeTitle(
    standing: SuggestionStanding,
    championName: string,
    pool: string,
) {
    return {
        heading: `${championName}: ${formatPoints(standing.edge.total)} pp against the average of the ${pool}`,
        rows: edgeTerms(standing).map((term) => ({
            key: term.key,
            label: term.label,
            value: formatPoints(term.rating),
        })),
    };
}

// What qualifies a row

// A thin pair is flagged when it carries at least this share of the row's
// error. Not fitted: half is where "much of the error" starts. On draft
// states sampled from the hosted dataset dated 2026-12-21, about one in
// seven named contenders in mid draft is above it, and about half of those
// with one enemy visible, where that enemy is the only pair there is.
export const THIN_TERM_MIN_ERROR_SHARE = 0.5;

export function thinTermWarning(evidence: SuggestionEvidence | undefined) {
    const thin = evidence?.thinTerm;
    return thin && thin.errorShare >= THIN_TERM_MIN_ERROR_SHARE ? thin : null;
}

export function thinTermTitle(thin: ThinTerm, otherName: string) {
    return `Thin data: ${formatGames(thin.games)} games ${
        thin.kind === "duo" ? "with" : "against"
    } ${otherName} (${ROLE_WORD[thin.role]}). With that few, the Medium risk estimate for this ${
        thin.kind === "duo" ? "duo" : "matchup"
    } leans more on the two champions' own win rates than on these games, and most of this row's margin of error comes from it.`;
}

// Standing of a row among the contenders

// How far the leader of a role stands from the others, in one word
// (landscape.ts: clear from CLEAR_PROBABILITY, lean from LEAN_PROBABILITY).
export const VERDICT_WORD: Record<SuggestionVerdict, string> = {
    clear: "clear",
    lean: "lean",
    "toss-up": "toss-up",
};

export function standingTitle(
    standing: SuggestionStanding,
    landscape: RoleLandscape,
    leaderName: string,
    pool: string,
) {
    if (standing.tier === "leader" && landscape.verdictCappedBy) {
        // Called lean, but nobody needs to be close to it.
        return `Highest estimate of the ${pool} (${VERDICT_WORD[landscape.verdict]}): well ahead on these numbers, but played mostly in other roles, so not called clear.`;
    }
    if (standing.tier === "leader") {
        return `Highest estimate of the ${pool} (${VERDICT_WORD[landscape.verdict]}).`;
    }
    if (standing.tier !== "contender") return "";
    // Only a toss-up is called too close to tell apart.
    if (landscape.verdict === "toss-up") {
        return `In contention: too close to ${leaderName} to tell apart on these numbers.`;
    }
    return landscape.verdict === "clear" || landscape.verdictCappedBy
        ? `In contention: among the closest to ${leaderName}, which is well ahead on these numbers.`
        : `In contention: close behind ${leaderName} on these numbers.`;
}

// Where each row sits in a run of neighbouring rows that are in contention,
// in the order the table shows them. The table draws a bracket along each
// run. Rows join only when the list holds one role: a bracket then encloses
// champions that were compared with each other. With several roles listed
// every row stands on its own, because neighbours of different roles were
// never compared and neighbours of the same role may have rows of their
// group elsewhere.
export type RunPosition = "single" | "start" | "middle" | "end";

export function contentionRuns(
    inContention: readonly boolean[],
    join: boolean,
): (RunPosition | undefined)[] {
    return inContention.map((own, i) => {
        if (!own) return undefined;
        const joinsPrevious = join && i > 0 && inContention[i - 1];
        const joinsNext =
            join && i < inContention.length - 1 && inContention[i + 1];
        return joinsPrevious
            ? joinsNext
                ? "middle"
                : "end"
            : joinsNext
              ? "start"
              : "single";
    });
}

// What the table has room for besides its own columns, by its measured
// width in px. The team sidebars are fixed, so the table is far narrower
// than the window: 781 in a 1440 window, 707 at 1366, 621 at 1280, 473 at
// 1100.
//
// Each step is at or above the width the table then needs with the widest
// champion name of the dataset (168 px, in a cell of 228), so that it never
// scrolls sideways for what this adds. Under the first step nothing is added
// and the table is as wide as it was.
//
// plain: star 48, role 61, champion 228, win rate 101 with the rail's room,
// info 44: 482. With the edge bars (136): 618.
// advanced: the three win rate columns of that setting take 308 more: 790.
// They take the room of the edge bars, which are left out. The arrow of a
// sorted column takes no width (Table.tsx).
export const TABLE_STEPS = {
    plain: { rail: 520, edge: 620 },
    advanced: { rail: 830, edge: Infinity },
} as const;

export type TableLayout = {
    edge: boolean;
    // Whether the win rate leaves room at its right for the rail. Without
    // it the rail is drawn over the cell's own padding.
    railRoom: boolean;
};

export function tableLayout(width: number, advanced: boolean): TableLayout {
    const steps = TABLE_STEPS[advanced ? "advanced" : "plain"];
    return {
        edge: width >= steps.edge,
        railRoom: width >= steps.rail,
    };
}

export function sameTableLayout(a: TableLayout, b: TableLayout) {
    return a.edge === b.edge && a.railRoom === b.railRoom;
}
