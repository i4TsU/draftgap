/*
How far a candidate's estimate can be from its true value under the model the
analysis already uses: an additive log-odds model whose pair effects have the
measured role-pair spread (role-pair-priors.ts).

What this error covers: sampling noise in the cells, and the part of a real
effect that shrinking toward the prior removes. Nothing else. It says nothing
about who plays a pick (a champion's few off-role players are not a sample of
everyone who might pick it there), about effects that are shared between
cells of one champion, or about the model itself. It was checked only inside
a simulation built from the same model and the real game counts; it has not
been validated against a later dataset or against game outcomes. Statements
derived from it (landscape.ts) are statements about the numbers, not
about the game.
*/
import { RiskLevel } from "../risk/risk-level";

export const RATING_PER_LOGIT = 400 / Math.LN10;

// The risk level whose priors are the measured ones. Errors, the probability
// of being best and the verdict are always computed on estimates at this
// level, whatever level the win rate column is shown at.
export const MEASURED_RISK_LEVEL: RiskLevel = "medium";

// Standard deviation, in win rate, of the drift between a champion's
// current-patch win rate and its win rate in the rest of the 30-day window.
// Measured on the hosted 30-day and current-patch datasets dated 2026-12-21
// (Emerald+, patch 16.24.1; the hosted dataset has no tier choice):
// 0.35 percentage points, 90% interval 0.29 to 0.42. For the champion-roles
// that pass the default games filter it makes up less than 1% of the champion
// term's error variance, because the 30-day prior has little weight there, so
// the error is not sensitive to it.
export const CHAMPION_DRIFT_SD = 0.0035;

// Spread, in win rate, of champion win rates around 50%. Used only as the
// error of a champion term that has no games at all behind it, which the
// minimum-games filter keeps out of the suggestions. A rough figure (about
// two percentage points between champions on the dataset above), not fitted.
export const CHAMPION_SPREAD_SD = 0.02;

// Error variance (rating squared) of one duo or matchup term.
//
// games: the averaged games of the two page views, as used by the estimate.
// maxViewGames: the larger view. The two views are largely the same games,
//     so their average carries about as much information as the larger one.
// priorGames: the prior the estimate was shrunk with.
// measuredPriorGames: the measured prior of the role pair (the table value at
//     the medium risk level), which is what defines the real spread.
// expectedWinrate: the win rate the base rates predict for the pair.
//
// The first part is sampling noise that survives the shrinking, the second
// the real effect the shrinking removed. When priorGames equals
// measuredPriorGames and the views are equal this is the posterior variance
// (2 * RATING_PER_LOGIT)^2 / (games + priorGames) at a 50% expectation.
export function pairTermVariance(term: {
    games: number;
    maxViewGames: number;
    priorGames: number;
    measuredPriorGames: number;
    expectedWinrate: number;
}) {
    const total = term.games + term.priorGames;
    const kept = total > 0 ? term.games / total : 0;
    const p = Math.max(0.0001, Math.min(0.9999, term.expectedWinrate));

    const sampling =
        term.maxViewGames > 0
            ? (kept * kept) / (4 * p * (1 - p) * term.maxViewGames)
            : 0;
    const removed =
        term.measuredPriorGames > 0
            ? ((1 - kept) * (1 - kept)) / term.measuredPriorGames
            : 0;

    return (2 * RATING_PER_LOGIT) ** 2 * (sampling + removed);
}

// Error variance (rating squared) of the champion term: the current-patch
// win rate shrunk toward the 30-day win rate with priorGames. The estimate
// is a weighted mean of the current-patch rate and the rate in the rest of
// the window; the rest of the window is off by its own sampling noise and by
// the drift between the two.
export function championTermVariance(term: {
    currentGames: number;
    fullGames: number;
    priorGames: number;
}) {
    const currentGames = Math.max(0, term.currentGames);
    const fullGames = Math.max(currentGames, term.fullGames);
    const restGames = fullGames - currentGames;
    const scale = (4 * RATING_PER_LOGIT) ** 2;

    if (fullGames === 0) return scale * CHAMPION_SPREAD_SD ** 2;

    // Weight of the current-patch rate in the estimate. The 30-day rate the
    // prior points at contains the current patch too, hence the second term.
    const currentShare = currentGames / fullGames;
    const total = currentGames + term.priorGames;
    const weight =
        restGames === 0
            ? 1
            : total > 0
              ? (currentGames + term.priorGames * currentShare) / total
              : 0;

    const currentVariance = currentGames > 0 ? 0.25 / currentGames : 0;
    const restVariance =
        restGames > 0 ? 0.25 / restGames + CHAMPION_DRIFT_SD ** 2 : 0;

    return (
        scale *
        (weight * weight * currentVariance +
            (1 - weight) * (1 - weight) * restVariance)
    );
}
