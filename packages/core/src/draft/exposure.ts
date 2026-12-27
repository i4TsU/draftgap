/*
Counter-exposure: how badly a candidate's matchup can turn out against the
picks the enemy may still make in the lane roles that are open. Display data
only: it never enters a rating, because aggregate data cannot say how often
opponents pick a counter.

The measure is the mean of the worst quarter of the candidate's possible
matchup terms, over both which answer the enemy picks (by pick share) and
what the true term against that answer is (its estimate and the error of
that estimate). Averaging the estimates alone would not do: a thinly played
candidate has every estimate shrunk toward zero and would look safe, when
the data only say less about it. With the error included, two candidates
with the same real spread of matchups get about the same exposure whatever
their sample sizes, and a candidate whose cells are mostly prior gets the
prior's answer, which is reported as "not enough data" instead of a number.
*/
import { Dataset } from "../models/dataset/Dataset";
import { Role } from "../models/Role";
import { priorGamesByRiskLevel } from "../risk/risk-level";
import { analyzeMatchupPair } from "./analysis";
import { getMatchupPriorGames } from "./role-pair-priors";
import { normalCdf, normalPdf } from "./tiers";
import { MEASURED_RISK_LEVEL, pairTermVariance } from "./uncertainty";
import { getStats } from "./utils";

// The enemy roles a candidate meets in lane.
export const LANE_OPPONENT_ROLES: Readonly<Record<Role, readonly Role[]>> = {
    [Role.Top]: [Role.Top],
    [Role.Jungle]: [Role.Jungle],
    [Role.Middle]: [Role.Middle],
    [Role.Bottom]: [Role.Bottom, Role.Support],
    [Role.Support]: [Role.Support, Role.Bottom],
};

// The share of outcomes, from the worst up, that the exposure averages.
export const EXPOSURE_TAIL = 0.25;

// An answer needs this share of the enemy role's 30-day games to count.
// Rarely played answers would otherwise fill the tail with their priors.
export const MIN_ANSWER_PICK_SHARE = 0.005;

// Below this pick-weighted share of data in the estimates (games / (games +
// prior) per answer) the exposure is mostly the prior and is not reported.
// Not fitted: half is where "mostly" starts. In known-truth worlds built
// from the hosted 30-day dataset dated 2026-12-21 (Emerald+; 8 worlds, run
// on 2026-12-22) the estimate was unbiased at every data share, but below a
// half it followed a candidate's true worst quarter only loosely
// (correlation within a role 0.3 to 0.6, against 0.67 to 0.90 above) and
// was little better than quoting the role's average. About half of the
// suggested champion-roles on that dataset are above the cut-off against
// their own lane.
export const MIN_EXPOSURE_DATA_SHARE = 0.5;

export const MAX_COUNTERS_SHOWN = 3;

export type CounterExposure = {
    enemyRole: Role;
    // "not-enough-data": the estimates are mostly prior; tailMean is absent.
    status: "ok" | "not-enough-data";
    // Mean matchup term over the worst EXPOSURE_TAIL of outcomes, in rating.
    // More negative means more exposed.
    tailMean?: number;
    // Pick-weighted mean of the estimated terms, in rating.
    mean: number;
    // Pick-weighted share of data in the estimates, 0 to 1.
    dataShare: number;
    // Number of answers considered.
    answers: number;
    // The answers with the lowest estimated terms, worst first, negative
    // terms only. Estimates are shrunk, so a thinly played answer does not
    // get here on a handful of games.
    counters: {
        championKey: string;
        rating: number;
        games: number;
        pickShare: number;
    }[];
};

// The mean of the lowest `tail` share of a mixture of normals.
export function mixtureTailMean(
    components: readonly { weight: number; mean: number; sd: number }[],
    tail: number,
) {
    const total = components.reduce((sum, c) => sum + c.weight, 0);
    if (components.length === 0 || !(total > 0)) return undefined;

    let low = Infinity;
    let high = -Infinity;
    for (const c of components) {
        low = Math.min(low, c.mean - 8 * c.sd);
        high = Math.max(high, c.mean + 8 * c.sd);
    }
    const below = (x: number) =>
        components.reduce(
            (sum, c) =>
                sum +
                (c.weight / total) *
                    (c.sd > 0
                        ? normalCdf((x - c.mean) / c.sd)
                        : x >= c.mean
                          ? 1
                          : 0),
            0,
        );
    // The tail quantile, by bisection.
    for (let i = 0; i < 60; i++) {
        const middle = (low + high) / 2;
        if (below(middle) < tail) low = middle;
        else high = middle;
    }
    const quantile = (low + high) / 2;

    let partial = 0;
    let mass = 0;
    for (const c of components) {
        const weight = c.weight / total;
        if (c.sd > 0) {
            const z = (quantile - c.mean) / c.sd;
            const share = normalCdf(z);
            partial += weight * (c.mean * share - c.sd * normalPdf(z));
            mass += weight * share;
        } else if (c.mean <= quantile) {
            partial += weight * c.mean;
            mass += weight;
        }
    }
    return mass > 0 ? partial / mass : undefined;
}

// The exposure of one candidate to one open enemy role. unavailable holds
// the champions the enemy cannot pick any more (picked or banned).
export function getCounterExposure(
    fullDataset: Dataset,
    championKey: string,
    role: Role,
    enemyRole: Role,
    unavailable: ReadonlySet<string> = new Set(),
): CounterExposure {
    const priorGames = priorGamesByRiskLevel[MEASURED_RISK_LEVEL];
    const pairPriorGames = getMatchupPriorGames(
        role,
        enemyRole,
        priorGames,
        fullDataset.rankOffsets !== undefined,
    );

    // The pick share is taken among every champion in the role, so that an
    // answer does not pass the floor only because others are unavailable.
    const roleGames: [string, number][] = [];
    let totalGames = 0;
    for (const answerKey of Object.keys(fullDataset.championData)) {
        const games = getStats(fullDataset, answerKey, enemyRole).games;
        totalGames += games;
        roleGames.push([answerKey, games]);
    }

    const answers: {
        championKey: string;
        weight: number;
        mean: number;
        sd: number;
        games: number;
        pickShare: number;
    }[] = [];
    let weightTotal = 0;
    for (const [answerKey, games] of roleGames) {
        if (answerKey === championKey || unavailable.has(answerKey)) continue;
        if (!(totalGames > 0 && games / totalGames >= MIN_ANSWER_PICK_SHARE))
            continue;

        const pair = analyzeMatchupPair(
            fullDataset,
            role,
            championKey,
            enemyRole,
            answerKey,
            priorGames,
        );
        answers.push({
            championKey: answerKey,
            weight: games,
            mean: pair.result.rating,
            sd: Math.sqrt(
                pairTermVariance({
                    games: pair.result.games,
                    maxViewGames: pair.maxViewGames,
                    priorGames: pairPriorGames,
                    measuredPriorGames: pairPriorGames,
                    expectedWinrate: pair.expectedWinrate,
                }),
            ),
            games: pair.result.games,
            pickShare: games / totalGames,
        });
        weightTotal += games;
    }

    let mean = 0;
    let dataShare = 0;
    for (const answer of answers) {
        const weight = answer.weight / weightTotal;
        mean += weight * answer.mean;
        dataShare += (weight * answer.games) / (answer.games + pairPriorGames);
    }

    const tailMean =
        dataShare >= MIN_EXPOSURE_DATA_SHARE
            ? mixtureTailMean(answers, EXPOSURE_TAIL)
            : undefined;

    return {
        enemyRole,
        status: tailMean === undefined ? "not-enough-data" : "ok",
        ...(tailMean === undefined ? {} : { tailMean }),
        mean,
        dataShare,
        answers: answers.length,
        counters: answers
            .filter((answer) => answer.mean < 0)
            .sort((a, b) => a.mean - b.mean)
            .slice(0, MAX_COUNTERS_SHOWN)
            .map((answer) => ({
                championKey: answer.championKey,
                rating: answer.mean,
                games: answer.games,
                pickShare: answer.pickShare,
            })),
    };
}

// One exposure per lane role the enemy has not filled yet; none when the
// candidate's lane opponents are all picked. unavailable: the bans and the
// champions picked on the candidate's own team.
export function getCounterExposures(
    fullDataset: Dataset,
    championKey: string,
    role: Role,
    enemy: ReadonlyMap<Role, string>,
    unavailable: ReadonlySet<string> = new Set(),
) {
    const taken = new Set([...unavailable, ...enemy.values()]);
    return LANE_OPPONENT_ROLES[role]
        .filter((enemyRole) => !enemy.has(enemyRole))
        .map((enemyRole) =>
            getCounterExposure(
                fullDataset,
                championKey,
                role,
                enemyRole,
                taken,
            ),
        );
}
