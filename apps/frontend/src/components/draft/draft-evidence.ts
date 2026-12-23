/*
What the draft table says about a suggestion list besides its win rates:
whether one champion stands apart (the verdict), which rows are in
contention, how a row's edge over its role's field splits, what qualifies a
row, and how a row fares against the picks the other team still has open.
All of it is read from packages/core/src/draft (landscape.ts, suggestions.ts,
exposure.ts). This module only turns it into words and sizes; the components
next to it (DraftVerdict.tsx, DraftTableCells.tsx) draw them.

Rules for everything a player reads here:

- A verdict names its champion and never means "the first row": the risk
  level, pinned favourites and a user sort all change the order of the table.
- The numbers describe how players' games went. Texts say what the numbers
  show ("stands apart on these numbers", "its players fall short against X"),
  never that a pick is the right one.
- The probability behind a verdict is never shown. Edges are shown as
  percentage points of win rate, the unit of the win rate column.
- Nothing is said when there is nothing to say: a row without a warning has
  no marker, a list without open enemy lanes has no answers.
*/
import type { CounterExposure } from "@draftgap/core/src/draft/exposure";
import {
    MAX_CONTENDERS_SHOWN,
    MIN_LEADER_ROLE_SHARE,
    suggestionKey,
    type RoleLandscape,
    type SuggestionLandscape,
    type SuggestionRef,
    type SuggestionStanding,
    type SuggestionVerdict,
} from "@draftgap/core/src/draft/landscape";
import type {
    SuggestionEvidence,
    ThinTerm,
} from "@draftgap/core/src/draft/suggestions";
import { Role, ROLES } from "@draftgap/core/src/models/Role";
import { ratingToWinrate } from "@draftgap/core/src/rating/ratings";

// A sentence whose champions the renderer draws with their icons.
export type TextPart = string | { championKey: string };

export function plainText(
    parts: readonly TextPart[],
    championName: (championKey: string) => string,
) {
    return parts
        .map((part) =>
            typeof part === "string" ? part : championName(part.championKey),
        )
        .join("");
}

export const ROLE_WORD: Record<Role, string> = {
    [Role.Top]: "top",
    [Role.Jungle]: "jungle",
    [Role.Middle]: "mid",
    [Role.Bottom]: "bot",
    [Role.Support]: "support",
};

// The role in a mark too small for the word.
export const ROLE_SHORT: Record<Role, string> = {
    [Role.Top]: "top",
    [Role.Jungle]: "jgl",
    [Role.Middle]: "mid",
    [Role.Bottom]: "bot",
    [Role.Support]: "sup",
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

function formatShare(share: number) {
    const percent = share * 100;
    return percent > 0 && percent < 1 ? "under 1%" : `${Math.round(percent)}%`;
}

function formatGames(games: number) {
    return Math.round(games).toLocaleString("en-US");
}

// The verdict

export const VERDICT_TEXT: Record<
    SuggestionVerdict,
    { label: string; title: string }
> = {
    clear: {
        label: "clear",
        title: "One champion stands apart from the others on these numbers.",
    },
    lean: {
        label: "lean",
        title: "One champion is ahead on these numbers, and others are close to it.",
    },
    "toss-up": {
        label: "toss-up",
        title: "The numbers cannot tell the champions at the top apart. Their order means little.",
    },
};

// The tooltip of the tag. A verdict held back by the role share has the
// word "lean" but not its meaning: nobody needs to be close to the leader.
export function verdictTitle(summary: VerdictSummary) {
    return summary.heldBackRoleShare === undefined
        ? VERDICT_TEXT[summary.verdict].title
        : "One champion stands apart on these numbers, but it is played mostly in other roles, so it is not called clear.";
}

export type VerdictSummary = {
    role: Role;
    verdict: SuggestionVerdict;
    leader: SuggestionRef;
    // The contenders named after the leader, and how many more there are.
    named: SuggestionRef[];
    more: number;
    candidates: number;
    // Set when "clear" was withheld because the leader is played mostly in
    // other roles: the leader's share of its games in this role.
    heldBackRoleShare?: number;
    // Set when another champion has the highest shown win rate, which
    // happens away from the medium risk level.
    shownFirst?: SuggestionRef;
};

export function summarizeVerdict(
    landscape: RoleLandscape,
    leaderRoleShare: number | undefined,
): VerdictSummary {
    return {
        role: landscape.role,
        verdict: landscape.verdict,
        leader: landscape.leader,
        named: landscape.contenders.slice(1, MAX_CONTENDERS_SHOWN),
        more: landscape.contendersNotShown,
        candidates: landscape.candidates,
        ...(landscape.verdictCappedBy === "role-share" &&
        leaderRoleShare !== undefined
            ? { heldBackRoleShare: leaderRoleShare }
            : {}),
        ...(landscape.leaderShownFirst
            ? {}
            : { shownFirst: landscape.shownFirst }),
    };
}

function championList(refs: readonly SuggestionRef[], more: number) {
    const parts: TextPart[] = [];
    refs.forEach((ref, i) => {
        if (i > 0) {
            parts.push(i === refs.length - 1 && more === 0 ? " and " : ", ");
        }
        parts.push({ championKey: ref.championKey });
    });
    if (more > 0) parts.push(` and ${more} more`);
    return parts;
}

// One sentence that names the leader, the contenders shown and how many
// more there are.
export function verdictSentence(summary: VerdictSummary): TextPart[] {
    const leader = { championKey: summary.leader.championKey };
    const others = championList(summary.named, summary.more);
    const hasOthers = summary.named.length > 0;
    const one = summary.named.length + summary.more === 1;

    if (summary.heldBackRoleShare !== undefined) {
        return [
            leader,
            ` is well ahead on these numbers, but only ${formatShare(summary.heldBackRoleShare)} of its games are ${ROLE_WORD[summary.role]}: the numbers describe the players who take it there, not everyone who might.`,
            ...(hasOthers ? [" Next: ", ...others, "."] : []),
        ];
    }
    if (summary.verdict === "clear") {
        return [
            leader,
            " stands apart from the others on these numbers.",
            ...(hasOthers ? [" Closest: ", ...others, "."] : []),
        ];
    }
    if (summary.verdict === "lean") {
        return [
            leader,
            " is ahead on these numbers.",
            ...(hasOthers ? [" Close behind: ", ...others, "."] : []),
        ];
    }
    return hasOthers
        ? [
              leader,
              " is highest, but ",
              ...others,
              ` ${one ? "is" : "are"} too close to tell apart.`,
          ]
        : [leader, " is highest, by a small margin."];
}

// Shown when the champion the verdict names is not the one with the highest
// win rate in the table.
export function shownFirstSentence(summary: VerdictSummary): TextPart[] {
    if (!summary.shownFirst) return [];
    return [
        "At this risk level ",
        { championKey: summary.shownFirst.championKey },
        " shows the highest win rate; the verdict is always measured at Medium.",
    ];
}

// The list as a whole

// Above this share of real difference in the spread of the estimates the
// order of the list is called mostly real; below the lower bound noise is
// about as large as the differences. Not fitted: landscape.ts places the
// meaning of resolution at "near 1" and "toward 0.5 and below". On draft
// states sampled from the hosted dataset dated 2026-12-21 a whole-role list
// has 0.92 to 0.96 with no pick visible, 0.6 to 0.85 in mid draft and 0.5 to
// 0.7 at the last pick.
export const RESOLUTION_MOSTLY_REAL = 0.8;
export const RESOLUTION_AS_MUCH_NOISE = 0.6;

export type ListSummary = {
    candidates: number;
    // Standard deviation of the candidates' estimates, in points.
    spreadPoints: number;
    resolved: "mostly" | "partly" | "half";
};

export function summarizeList(landscape: RoleLandscape): ListSummary {
    return {
        candidates: landscape.candidates,
        spreadPoints: ratingToPoints(landscape.spread),
        resolved:
            landscape.resolution >= RESOLUTION_MOSTLY_REAL
                ? "mostly"
                : landscape.resolution >= RESOLUTION_AS_MUCH_NOISE
                  ? "partly"
                  : "half",
    };
}

// How much of the spread the data resolve, as the sentence that follows
// the spread.
const RESOLVED_TEXT: Record<
    ListSummary["resolved"],
    { label: string; title: string }
> = {
    mostly: {
        label: "Little of that is noise.",
        title: "The margin of error is small next to the spread, so the order of the list as a whole means something.",
    },
    partly: {
        label: "Part of that is noise.",
        title: "The margin of error is a sizeable part of the spread. The order means something across the list, less so between neighbours.",
    },
    half: {
        label: "The margin of error is about as large.",
        title: "Small samples blur most of the differences. The order among the champions at the top means little.",
    },
};

// pool: what the candidates are, in the plural ("bot candidates",
// "bot favourites"). visiblePicks: how many picks of both teams the list is
// compared against.
export function listSentence(
    summary: ListSummary,
    pool: string,
    visiblePicks: number,
) {
    const resolved = RESOLVED_TEXT[summary.resolved];
    const points = summary.spreadPoints.toFixed(1);
    return {
        label: `${summary.candidates} ${pool}, typically ±${points} pp from their average. ${resolved.label}`,
        title:
            `The estimated win rates of the ${summary.candidates} ${pool} have a standard deviation of ${points} percentage points. ${resolved.title}` +
            (visiblePicks === 0
                ? " No picks are visible yet, so the list compares each champion's own win rate in the role."
                : ""),
    };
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
    } ${otherName} (${ROLE_WORD[thin.role]}). With that few, the estimate for this ${
        thin.kind === "duo" ? "duo" : "matchup"
    } leans more on the two champions' own win rates than on these games, and most of this row's margin of error comes from it.`;
}

export type OffRole = {
    // The role the champion has the most games in.
    mainRole: Role;
    mainShare: number;
    roleShare: number;
};

// Set when the champion has less than half of its games in this role and
// more of them in another one. gamesByRole: its 30-day games per role.
export function offRole(
    role: Role,
    roleShare: number | undefined,
    gamesByRole: readonly number[],
): OffRole | null {
    if (roleShare === undefined || !(roleShare < MIN_LEADER_ROLE_SHARE)) {
        return null;
    }
    const total = gamesByRole.reduce((sum, games) => sum + games, 0);
    let mainRole: Role = role;
    for (const other of ROLES) {
        if ((gamesByRole[other] ?? 0) > (gamesByRole[mainRole] ?? 0)) {
            mainRole = other;
        }
    }
    if (mainRole === role || !(total > 0)) return null;
    return {
        mainRole,
        mainShare: (gamesByRole[mainRole] ?? 0) / total,
        roleShare,
    };
}

export function offRoleText(off: OffRole, role: Role, championName: string) {
    return {
        // The mark is text, one element: the table makes its rows anew as
        // it scrolls, and most rows deep in a list carry this mark.
        label: `${off.mainShare >= 0.5 ? "mostly" : "more"} ${ROLE_SHORT[off.mainRole]}`,
        short: ROLE_SHORT[off.mainRole],
        title: `${championName} is played ${
            off.mainShare >= 0.5 ? "mostly" : "more often"
        } ${ROLE_WORD[off.mainRole]}: ${formatShare(off.roleShare)} of its games are ${ROLE_WORD[role]}. The numbers describe the players who take it there, not everyone who might, and the margin of error does not cover that.`,
    };
}

// Standing of a row among the contenders

export function standingTitle(
    standing: SuggestionStanding,
    landscape: RoleLandscape,
    leaderName: string,
    pool: string,
) {
    if (standing.tier === "leader") {
        return `Highest estimate of the ${pool} (${VERDICT_TEXT[landscape.verdict].label}).`;
    }
    if (standing.tier !== "contender") return "";
    // In step with the sentence above the table (verdictSentence), which
    // calls only a toss-up too close to tell apart.
    if (landscape.verdict === "toss-up") {
        return `In contention: too close to ${leaderName} to tell apart on these numbers.`;
    }
    return landscape.verdict === "clear" || landscape.verdictCappedBy
        ? `In contention: among the closest to ${leaderName}, which is well ahead on these numbers.`
        : `In contention: close behind ${leaderName} on these numbers.`;
}

// The rows the line above the table names: with one role listed, the
// contenders its sentence names; with several, each role's leader. These
// are the rows that show their exposure. Keyed by suggestionKey.
export function namedSuggestions(landscape: SuggestionLandscape) {
    const named = new Set<string>();
    for (const role of landscape.byRole.values()) {
        const refs =
            landscape.byRole.size === 1
                ? role.contenders.slice(0, MAX_CONTENDERS_SHOWN)
                : [role.leader];
        for (const ref of refs) {
            named.add(suggestionKey(ref.championKey, ref.role));
        }
    }
    return named;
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

// Counter-exposure

// What the table has room for besides its own columns, by its measured
// width in px. The team sidebars are fixed, so the table is far narrower
// than the window: 781 in a 1440 window, 707 at 1366, 621 at 1280, 473 at
// 1100.
//
// The steps leave room for a name as long as "Heimerdinger" with its mark.
// A longer one is cut short until the table is wide enough for any name, so
// that the table never scrolls sideways for what this adds. Under the first
// step nothing is added and the table is as wide as it was.
//
// plain: star 48, role 61, win rate 101, info 44, champion up to 264 with
// its mark (224 with the mark's role alone), edge bars 136, answers 96.
// advanced: the three win rate columns of that setting take about 310. They
// give the numbers of the edge bars, which are left out.
export const TABLE_STEPS = {
    plain: { mark: 520, edge: 616, markWord: 660, answers: 752, anyName: 900 },
    advanced: {
        mark: 830,
        edge: Infinity,
        markWord: 830,
        answers: 930,
        anyName: 1060,
    },
} as const;

export type TableLayout = {
    // The mark of a champion played mostly in another role: "mostly mid",
    // the role alone, or nothing.
    offRole: "word" | "short" | "none";
    // Whether a long name is cut short.
    capName: boolean;
    edge: boolean;
    answers: boolean;
    // Whether the win rate leaves room at its right for the rail. Without
    // it the rail is drawn over the cell's own padding.
    railRoom: boolean;
};

export function tableLayout(width: number, advanced: boolean): TableLayout {
    const steps = TABLE_STEPS[advanced ? "advanced" : "plain"];
    return {
        offRole:
            width >= steps.markWord
                ? "word"
                : width >= steps.mark
                  ? "short"
                  : "none",
        capName: width >= steps.mark && width < steps.anyName,
        edge: width >= steps.edge,
        answers: width >= steps.answers,
        railRoom: width >= steps.mark,
    };
}

export function sameTableLayout(a: TableLayout, b: TableLayout) {
    return (
        a.offRole === b.offRole &&
        a.capName === b.capName &&
        a.edge === b.edge &&
        a.answers === b.answers &&
        a.railRoom === b.railRoom
    );
}

export type ExposureSummary = {
    // "not-enough-data" when no open role has enough data.
    status: CounterExposure["status"];
    // The answers to draw, lowest first, from the roles that have enough
    // data. Empty when the status is "not-enough-data" or when no answer has
    // a negative estimate.
    answers: { championKey: string; enemyRole: Role; rating: number }[];
    // One sentence per open lane role of the other team.
    lines: { enemyRole: Role; text: string }[];
    note: string;
};

export const MAX_ANSWERS_DRAWN = 3;

// otherTeam: who makes the picks the row is exposed to ("the enemy" for the
// ally list, "your team" for the opponent's list). Null when the other
// team's lane roles are filled.
export function summarizeExposure(
    exposures: readonly CounterExposure[],
    otherTeam: string,
    championName: (championKey: string) => string,
): ExposureSummary | null {
    if (exposures.length === 0) return null;

    const reported = exposures.filter(
        (exposure) =>
            exposure.status === "ok" && exposure.tailMean !== undefined,
    );
    const answers = reported
        .flatMap((exposure) =>
            exposure.counters.map((counter) => ({
                championKey: counter.championKey,
                enemyRole: exposure.enemyRole,
                rating: counter.rating,
            })),
        )
        .sort((a, b) => a.rating - b.rating)
        .slice(0, MAX_ANSWERS_DRAWN);

    const lines = exposures.map((exposure) => {
        const role = ROLE_WORD[exposure.enemyRole];
        if (!reported.includes(exposure)) {
            return {
                enemyRole: exposure.enemyRole,
                text: `Open ${role} picks: not enough data.`,
            };
        }
        const named = exposure.counters
            .map(
                (counter) =>
                    `${championName(counter.championKey)} ${formatPoints(counter.rating)}`,
            )
            .join(", ");
        // A counter's number is the matchup term: the win rate beside what
        // the two champions' own win rates predict. The average of the lower
        // quarter counts the error of each term in (exposure.ts), so it can
        // lie below every counter named, and the text has to say so.
        return {
            enemyRole: exposure.enemyRole,
            text:
                `Open ${role} picks: ` +
                (named
                    ? `its players fall furthest short of what the two win rates predict against ${named} (pp). The`
                    : "the") +
                ` lower quarter of its matchups, with the margin of error counted in, averages ${formatPoints(exposure.tailMean!)} pp.`,
        };
    });

    return {
        status: reported.length > 0 ? "ok" : "not-enough-data",
        answers,
        lines,
        note: `The data cannot say how often ${otherTeam} picks one of them.`,
    };
}
