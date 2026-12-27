/*
What a suggestion list says as a whole, per role: whether the candidate with
the highest estimate stands out, which candidates cannot be told apart from
it, and how each candidate's edge over the field splits into own strength,
synergy and counters. Display data only; nothing here changes the order of
the suggestions.

Rules a renderer can rely on:

- Everything is computed per role. A list that mixes the open roles gets one
  landscape for each; candidates are never compared across roles.
- Only eligible candidates take part (options.isEligible): the caller leaves
  out banned and unowned champions and champions that are already picked,
  also when the table merely moves them to the bottom. A suggestion that is
  not eligible has no standing.
- The verdict is about one named champion: the eligible candidate with the
  highest estimate at the medium risk level (RoleLandscape.leader). It is
  never about "the first row". The win rate column follows the risk setting,
  favourites can be pinned to the top and the user can sort by any column,
  so the first row may be another champion; leaderShownFirst says whether
  the leader also has the highest shown win rate among the eligible
  candidates, and shownFirst names the one that has. Rows are found by
  champion and role (standings), never by position.
- The verdict rests on the error model in uncertainty.ts: sampling error and
  shrinkage only. "clear" means clear on the numbers. A leader that is
  played mostly in another role is never given "clear" (verdictCappedBy),
  because the numbers then describe the few players who take it there.
*/
import { Role } from "../models/Role";
import { CandidateTerms, Suggestion } from "./suggestions";
import { effectiveCount, probabilityBest } from "./tiers";

export type SuggestionVerdict = "clear" | "lean" | "toss-up";

// The verdict follows the leader's probability of being the best of its
// role's eligible candidates: clear from CLEAR_PROBABILITY, lean from
// LEAN_PROBABILITY, toss-up below.
//
// What "clear" may claim: the leader is the best of the candidates compared
// in about 4 of 5 such lists. That figure comes from a simulation, not from
// game outcomes: known-truth worlds built from the hosted 30-day dataset
// dated 2026-12-21 (Emerald+, the only tier the hosted dataset has) with its
// real game counts, the measured role-pair spreads, pair cells tied to the
// simulated base rates, and the rank offsets added to the cells and fitted
// again in every world; 40 worlds x 420 draft states, run on 2026-12-22,
// 90% intervals by resampling worlds. With at least one enemy visible the
// leader of a "clear" list was truly the best in 0.83 [0.78, 0.87] of
// whole-role lists, 0.84 [0.82, 0.85] of pools of 15 and 0.85 [0.84, 0.86]
// of pools of 5. At 0.60, the value first proposed, it was 0.74 to 0.80,
// about 3 in 4. A "lean" leader was the best in about half (0.49 to 0.54),
// a "toss-up" leader in 0.25 to 0.38. With no enemy visible the probability
// runs high: whole-role leaders at 0.70 and above were given 0.91 on average
// and were the best in 0.83 [0.79, 0.88]. "About 4 in 5" still holds there;
// the probability itself should not be shown. Wording for the user must not
// claim more than this, and must not say "best pick": the simulation shares
// the model's assumptions (uncertainty.ts).
export const CLEAR_PROBABILITY = 0.7;
export const LEAN_PROBABILITY = 0.4;

// The contenders are the shortest run of candidates, from the highest
// estimate down, that together hold this much of the probability of being
// best. In the simulation above the run contained the truly best candidate
// in 0.81 to 0.85 of lists at every stage of the draft.
export const CONTENDER_PROBABILITY = 0.8;

// A renderer names at most this many contenders and must then say how many
// more there are (contendersNotShown): with two or more enemies visible the
// first five contained the truly best candidate in only 0.61 to 0.73 of
// simulated lists.
export const MAX_CONTENDERS_SHOWN = 5;

// A leader with less than this share of its champion's games in the role is
// played mostly elsewhere, and its list is not called "clear". Not fitted:
// half is where "mostly" starts. It binds often: on draft states sampled
// from the dataset above, 45% to 80% of whole-role leaders are such picks,
// by stage of the draft.
export const MIN_LEADER_ROLE_SHARE = 0.5;

export type SuggestionTier = "leader" | "contender" | "rest";

export type SuggestionStanding = {
    championKey: string;
    role: Role;
    tier: SuggestionTier;
    // Probability that this is the best eligible candidate of its role.
    pBest: number;
    // Estimate at the medium risk level over the mean of the role's eligible
    // candidates, in rating, and the sd of its error.
    estimate: number;
    errorSd: number;
    // The candidate's own terms at the configured risk level, each over the
    // mean of that term among the role's eligible candidates, in rating:
    // own strength (champion), synergy (duo) and counters (matchup). They sum
    // to total, which is the row's shown rating over the field's mean.
    edge: CandidateTerms;
};

export type SuggestionRef = {
    championKey: string;
    role: Role;
};

export type RoleLandscape = {
    role: Role;
    // Eligible candidates of the role.
    candidates: number;
    leader: SuggestionRef & { pBest: number };
    verdict: SuggestionVerdict;
    // Set when the probability alone would have said "clear".
    verdictCappedBy?: "role-share";
    // The eligible candidate with the highest shown win rate.
    shownFirst: SuggestionRef;
    leaderShownFirst: boolean;
    // Leader first, then by estimate. All of them, not only the ones shown.
    contenders: (SuggestionRef & { pBest: number })[];
    contendersNotShown: number;
    // 1 when one candidate holds all of the probability of being best, n
    // when n candidates share it equally.
    effectiveContenders: number;
    // Standard deviation of the candidates' estimates, in rating, and the
    // leader's estimate over the median candidate's.
    spread: number;
    leaderEdge: number;
    // Share of the variance between the estimates that is real difference
    // rather than error: var(estimates) / (var(estimates) + mean error
    // variance). Near 1 the order of the list means something; toward 0.5
    // and below, the order within the top group is mostly noise.
    resolution: number;
};

export type SuggestionLandscape = {
    byRole: Map<Role, RoleLandscape>;
    // Keyed by suggestionKey.
    standings: Map<string, SuggestionStanding>;
};

export function suggestionKey(championKey: string, role: Role) {
    return `${championKey}:${role}`;
}

export function verdictForProbability(pBest: number): SuggestionVerdict {
    return pBest >= CLEAR_PROBABILITY
        ? "clear"
        : pBest >= LEAN_PROBABILITY
          ? "lean"
          : "toss-up";
}

export function describeSuggestions(
    suggestions: readonly Suggestion[],
    options: {
        // Defaults to every suggestion.
        isEligible?: (suggestion: Suggestion) => boolean;
        // Defaults to every role in the list.
        roles?: readonly Role[];
    } = {},
): SuggestionLandscape {
    const byRole = new Map<Role, RoleLandscape>();
    const standings = new Map<string, SuggestionStanding>();

    const pools = new Map<Role, Suggestion[]>();
    for (const suggestion of suggestions) {
        if (!suggestion.evidence) continue;
        if (options.roles && !options.roles.includes(suggestion.role)) continue;
        if (options.isEligible && !options.isEligible(suggestion)) continue;
        const pool = pools.get(suggestion.role);
        if (pool) pool.push(suggestion);
        else pools.set(suggestion.role, [suggestion]);
    }

    for (const [role, unordered] of pools) {
        // A single candidate has nothing to be compared with.
        if (unordered.length < 2) continue;

        // By estimate; the champion key settles ties so that the order the
        // list arrives in never matters.
        const pool = [...unordered].sort(
            (a, b) =>
                b.evidence!.measured.total - a.evidence!.measured.total ||
                (a.championKey < b.championKey ? -1 : 1),
        );
        const estimates = pool.map((s) => s.evidence!.measured.total);
        const errorSds = pool.map((s) => s.evidence!.errorSd);
        const pBest = probabilityBest(estimates, errorSds);

        const count = pool.length;
        const mean = (values: number[]) =>
            values.reduce((sum, value) => sum + value, 0) / count;
        const estimateMean = mean(estimates);
        const fieldMean = {
            champion: mean(pool.map((s) => s.evidence!.own.champion)),
            duo: mean(pool.map((s) => s.evidence!.own.duo)),
            matchup: mean(pool.map((s) => s.evidence!.own.matchup)),
            total: mean(pool.map((s) => s.evidence!.own.total)),
        };

        let contenderCount = 0;
        let held = 0;
        while (contenderCount < count && held < CONTENDER_PROBABILITY) {
            held += pBest[contenderCount]!;
            contenderCount++;
        }

        pool.forEach((suggestion, i) => {
            const own = suggestion.evidence!.own;
            standings.set(suggestionKey(suggestion.championKey, role), {
                championKey: suggestion.championKey,
                role,
                tier:
                    i === 0
                        ? "leader"
                        : i < contenderCount
                          ? "contender"
                          : "rest",
                pBest: pBest[i]!,
                estimate: estimates[i]! - estimateMean,
                errorSd: errorSds[i]!,
                edge: {
                    champion: own.champion - fieldMean.champion,
                    duo: own.duo - fieldMean.duo,
                    matchup: own.matchup - fieldMean.matchup,
                    total: own.total - fieldMean.total,
                },
            });
        });

        const leader = pool[0]!;
        const byProbability = verdictForProbability(pBest[0]!);
        const capped =
            byProbability === "clear" &&
            leader.evidence!.roleShare < MIN_LEADER_ROLE_SHARE;

        // By the candidates' own terms at the configured risk level, which
        // order the rows exactly as the shown win rate does, with the same
        // tie rule as above. At the medium risk level these are the
        // estimates themselves, so the leader is shown first.
        const shownFirst = unordered.reduce((first, suggestion) => {
            const difference =
                suggestion.evidence!.own.total - first.evidence!.own.total;
            return difference > 0 ||
                (difference === 0 && suggestion.championKey < first.championKey)
                ? suggestion
                : first;
        });
        const leaderShownFirst = shownFirst === leader;

        const variance =
            estimates.reduce(
                (sum, estimate) => sum + (estimate - estimateMean) ** 2,
                0,
            ) /
            (count - 1);
        const errorVariance = mean(errorSds.map((sd) => sd * sd));
        const median =
            count % 2 === 1
                ? estimates[(count - 1) / 2]!
                : (estimates[count / 2 - 1]! + estimates[count / 2]!) / 2;

        byRole.set(role, {
            role,
            candidates: count,
            leader: {
                championKey: leader.championKey,
                role,
                pBest: pBest[0]!,
            },
            verdict: capped ? "lean" : byProbability,
            ...(capped ? { verdictCappedBy: "role-share" as const } : {}),
            shownFirst: { championKey: shownFirst.championKey, role },
            leaderShownFirst,
            contenders: pool.slice(0, contenderCount).map((s, i) => ({
                championKey: s.championKey,
                role,
                pBest: pBest[i]!,
            })),
            contendersNotShown: Math.max(
                0,
                contenderCount - MAX_CONTENDERS_SHOWN,
            ),
            effectiveContenders: effectiveCount(pBest),
            spread: Math.sqrt(variance),
            leaderEdge: estimates[0]! - median,
            resolution:
                variance + errorVariance > 0
                    ? variance / (variance + errorVariance)
                    : 0,
        });
    }

    return { byRole, standings };
}
