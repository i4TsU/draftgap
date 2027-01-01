import { Role, ROLES } from "../models/Role";
import { Dataset } from "../models/dataset/Dataset";
import { ratingToWinrate } from "../rating/ratings";
import { priorGamesByRiskLevel } from "../risk/risk-level";
import {
    AnalyzeChampionResult,
    AnalyzeDraftConfig,
    AnalyzeDuoResult,
    AnalyzeMatchupResult,
    DraftResult,
    analyzeChampion,
    analyzeDraft,
    analyzeDuoPair,
    analyzeMatchupPair,
} from "./analysis";
import { getMatchupPriorGames } from "./role-pair-priors";
import {
    MEASURED_RISK_LEVEL,
    championTermVariance,
    pairTermVariance,
} from "./uncertainty";
import { getStats } from "./utils";

// How many times the matchup against a lane opponent counts in a pick's
// score. Every other part counts once. This is the owner's choice, not a
// measurement: the lane is to be a major part of the score without drowning
// the rest (3 did). At 2 it is still a larger part of the difference between
// candidates than the other enemies together in every role. On the hosted
// dataset of 2026-12-31, over 25 sampled enemy teams per role, the spread of
// the lane term before weighting is 0.9 (jungle) to 1.4 points of win rate and
// that of the other enemies together 0.7 to 1.3 (jungle). 1 treats every
// matchup alike.
export const LANE_MATCHUP_WEIGHT = 2;

// Who a role lanes against: the same role, and in the bot lane both enemies.
export function isLaneOpponent(role: Role, enemyRole: Role) {
    const isBotLane = (r: Role) => r === Role.Bottom || r === Role.Support;
    return role === enemyRole || (isBotLane(role) && isBotLane(enemyRole));
}

// How likely each enemy champion is to be in each role (predictRoles).
export type RoleProbabilities = ReadonlyMap<string, ReadonlyMap<Role, number>>;

// How many times the matchup with one enemy counts. The roles of the enemies
// are mostly guesses while they pick: a lone Yasuo is mid in 6 of 10 games. So
// the extra weight of the lane is scaled by how likely the enemy is to be in
// that lane, and a pick made before the lane opponent is known is not ranked
// on a lane that may not happen. Enemies without probabilities are certain.
export function matchupWeight(
    role: Role,
    enemyRole: Role,
    enemyKey: string,
    enemyRoles?: RoleProbabilities,
) {
    if (!isLaneOpponent(role, enemyRole)) return 1;
    const probabilities = enemyRoles?.get(enemyKey);
    let inLane = 1;
    if (probabilities) {
        inLane = 0;
        for (const [possibleRole, probability] of probabilities) {
            if (isLaneOpponent(role, possibleRole)) inLane += probability;
        }
    }
    return 1 + (LANE_MATCHUP_WEIGHT - 1) * inLane;
}

// What a pick's score is made of, in rating. Duos with allies are left out on
// purpose: synergy does not count towards a pick.
export type CandidateTerms = {
    // Own strength. 0 when champion win rates are ignored.
    champion: number;
    // The matchups against the lane opponents, times their matchupWeight.
    lane: number;
    // The matchups against the other enemies.
    otherMatchups: number;
    total: number;
};

// The matchup with the largest share of a candidate's error, when that
// pair has fewer games than its role pair's measured prior, so that more than
// half of the term is prior. Cross-role pairs have large priors and small
// effects: such a term is often "thin" while adding little error, which
// errorShare shows.
export type ThinTerm = {
    // The enemy champion and its role.
    championKey: string;
    role: Role;
    games: number;
    // The measured prior of the role pair (the table value at medium).
    priorGames: number;
    // Share of the candidate's error variance that is this term's.
    errorShare: number;
};

export type SuggestionEvidence = {
    // At the configured risk level: what the score is built from.
    own: CandidateTerms;
    // The same terms at the medium risk level, whose priors are the measured
    // ones. Error, probability of being best and verdict
    // (landscape.ts) are defined on these, so they do not move with
    // the risk setting. Equal to own at medium.
    measured: CandidateTerms;
    // Standard deviation of the error of measured.total, in rating. Sampling
    // error and shrinkage only; see uncertainty.ts for what it leaves out. The
    // lane matchup's error is weighted like the matchup itself.
    errorSd: number;
    // Absent when the largest part of the error is the champion term, or a
    // pair with at least as many games as its prior.
    thinTerm?: ThinTerm;
    // The duos with the allies already picked, in rating, at the configured
    // risk level. Shown beside the score and never part of it.
    synergy: number;
    // The champion's 30-day games in this role.
    games: number;
    // Share of the champion's own 30-day games that are in this role. A low
    // value means the numbers describe the few players who take the champion
    // to this role, which no error figure here accounts for.
    roleShare: number;
    // Share of all 30-day games in this role that are this champion's.
    pickShare: number;
};

export type Suggestion = {
    championKey: string;
    role: Role;
    // What the list is ordered by, in rating: evidence.own.total. 0 is an
    // average pick. It is not a win rate prediction, because the lane matchup
    // counts up to LANE_MATCHUP_WEIGHT times and synergy not at all.
    score: number;
    // The draft with the candidate in it, unweighted and with the duos: the
    // same analysis as the team win rates. The ban suggestions read it.
    draftResult: DraftResult;
    // Set by getSuggestions. Optional so that a suggestion can still be
    // built from the fields above.
    evidence?: SuggestionEvidence;
};

type PairDetail = {
    expectedWinrate: number;
    maxViewGames: number;
};

type CandidateScore = {
    // Absent when champion win rates are ignored.
    champion: AnalyzeChampionResult | undefined;
    // One row per ally, in ascending order of the ally's role.
    duos: AnalyzeDuoResult[];
    // One row per enemy, in the order of the enemy map.
    matchups: AnalyzeMatchupResult[];
    matchupDetails: PairDetail[];
    // How many times each matchup counts.
    matchupWeights: number[];
    terms: CandidateTerms;
};

// A candidate's own rows, computed with the same functions the whole-draft
// analysis uses, so that adding them to the analysis of the draft without the
// candidate gives the analysis of the draft with it, and the weighted terms of
// its score.
function scoreCandidate(
    dataset: Dataset,
    fullDataset: Dataset,
    allies: readonly (readonly [Role, string])[],
    enemy: Map<Role, string>,
    championKey: string,
    role: Role,
    priorGames: number,
    ignoreChampionWinrates: boolean,
    enemyRoles: RoleProbabilities | undefined,
) {
    const champion = ignoreChampionWinrates
        ? undefined
        : analyzeChampion(dataset, fullDataset, role, championKey, priorGames);

    const duos: AnalyzeDuoResult[] = [];
    for (const [allyRole, allyKey] of allies) {
        // Rows name the lower role first, as analyzeDuos does.
        const pair =
            allyRole < role
                ? analyzeDuoPair(
                      fullDataset,
                      allyRole,
                      allyKey,
                      role,
                      championKey,
                      priorGames,
                  )
                : analyzeDuoPair(
                      fullDataset,
                      role,
                      championKey,
                      allyRole,
                      allyKey,
                      priorGames,
                  );
        duos.push(pair.result);
    }

    const matchups: AnalyzeMatchupResult[] = [];
    const matchupDetails: PairDetail[] = [];
    const matchupWeights: number[] = [];
    let lane = 0;
    let otherMatchups = 0;
    for (const [enemyRole, enemyKey] of enemy) {
        const pair = analyzeMatchupPair(
            fullDataset,
            role,
            championKey,
            enemyRole,
            enemyKey,
            priorGames,
        );
        matchups.push(pair.result);
        matchupDetails.push(pair);
        const weight = matchupWeight(role, enemyRole, enemyKey, enemyRoles);
        matchupWeights.push(weight);
        if (isLaneOpponent(role, enemyRole)) {
            lane += weight * pair.result.rating;
        } else {
            otherMatchups += pair.result.rating;
        }
    }

    const championRating = champion?.rating ?? 0;
    return {
        champion,
        duos,
        matchups,
        matchupDetails,
        matchupWeights,
        terms: {
            champion: championRating,
            lane,
            otherMatchups,
            total: championRating + lane + otherMatchups,
        },
    } satisfies CandidateScore;
}

// The error of a candidate's total at the medium risk level: the sum of its
// terms' error variances. Terms are treated as independent; the cells of one
// candidate share only a few percent of their games.
function measureCandidate(
    fullDataset: Dataset,
    role: Role,
    games: number,
    score: CandidateScore,
) {
    const priorGames = priorGamesByRiskLevel[MEASURED_RISK_LEVEL];
    const centred = fullDataset.rankOffsets !== undefined;

    let variance = 0;
    let largest = 0;

    // Ignoring champion win rates drops the champion term from the estimate,
    // and so from its error.
    if (score.champion) {
        variance = championTermVariance({
            currentGames: score.champion.games,
            fullGames: games,
            priorGames,
        });
        largest = variance;
    }

    // The pair with the largest error, if a pair it is.
    let largestPair: Omit<ThinTerm, "errorShare"> | undefined;
    for (let i = 0; i < score.matchups.length; i++) {
        const row = score.matchups[i]!;
        const detail = score.matchupDetails[i]!;
        const pairPriorGames = getMatchupPriorGames(
            role,
            row.roleB,
            priorGames,
            centred,
        );
        const termVariance =
            score.matchupWeights[i]! ** 2 *
            pairTermVariance({
                games: row.games,
                maxViewGames: detail.maxViewGames,
                priorGames: pairPriorGames,
                measuredPriorGames: pairPriorGames,
                expectedWinrate: detail.expectedWinrate,
            });
        variance += termVariance;
        if (termVariance <= largest) continue;
        largest = termVariance;
        largestPair = {
            championKey: row.championKeyB,
            role: row.roleB,
            games: row.games,
            priorGames: pairPriorGames,
        };
    }

    const errorSd = Math.sqrt(variance);
    if (!largestPair || largestPair.games >= largestPair.priorGames) {
        return { errorSd };
    }
    return {
        errorSd,
        thinTerm: { ...largestPair, errorShare: largest / variance },
    };
}

// The analysis of the draft with the candidate, built from the analysis of
// the draft without it and the candidate's own terms. Rows and sums are put
// in the order analyzeDraft produces for the same team, so the result is the
// same down to the last bit of the totals.
function withCandidate(
    base: DraftResult,
    allies: readonly (readonly [Role, string])[],
    role: Role,
    score: CandidateScore,
): DraftResult {
    const allyChampionRating = score.champion
        ? {
              championResults: [
                  ...base.allyChampionRating.championResults,
                  score.champion,
              ],
              totalRating:
                  base.allyChampionRating.totalRating + score.champion.rating,
          }
        : base.allyChampionRating;

    // analyzeDuos walks the pairs of the team in ascending role order.
    const insertAt = allies.filter(([allyRole]) => allyRole < role).length;
    const size = allies.length + 1;
    const duoResults: AnalyzeDuoResult[] = [];
    let duoRating = 0;
    let nextBaseRow = 0;
    for (let i = 0; i < size; i++) {
        for (let j = i + 1; j < size; j++) {
            const row =
                i === insertAt
                    ? score.duos[j - 1]!
                    : j === insertAt
                      ? score.duos[i]!
                      : base.allyDuoRating.duoResults[nextBaseRow++]!;
            duoResults.push(row);
            duoRating += row.rating;
        }
    }
    const allyDuoRating = { duoResults, totalRating: duoRating };

    const matchupRating = {
        matchupResults: [
            ...base.matchupRating.matchupResults,
            ...score.matchups,
        ],
        totalRating: score.matchups.reduce(
            (total, row) => total + row.rating,
            base.matchupRating.totalRating,
        ),
    };

    const totalRating =
        allyChampionRating.totalRating +
        allyDuoRating.totalRating +
        matchupRating.totalRating -
        base.enemyChampionRating.totalRating -
        base.enemyDuoRating.totalRating;

    return {
        allyChampionRating,
        enemyChampionRating: base.enemyChampionRating,
        allyDuoRating,
        enemyDuoRating: base.enemyDuoRating,
        matchupRating,
        totalRating,
        winrate: ratingToWinrate(totalRating),
    };
}

export function getSuggestions(
    dataset: Dataset,
    synergyMatchupDataset: Dataset,
    team: Map<Role, string>,
    enemy: Map<Role, string>,
    config: AnalyzeDraftConfig,
    // Leave out when the enemies' roles are certain.
    enemyRoles?: RoleProbabilities,
) {
    const remainingRoles = ROLES.filter((role) => !team.has(role));
    const enemyChampions = new Set(enemy.values());
    const allyChampions = new Set(team.values());

    const priorGames = priorGamesByRiskLevel[config.riskLevel];
    const measuredPriorGames = priorGamesByRiskLevel[MEASURED_RISK_LEVEL];

    // Only the candidate's own rows differ between the rows of a list, so
    // the rest of the draft is analyzed once.
    const base = analyzeDraft(
        dataset,
        synergyMatchupDataset,
        team,
        enemy,
        config,
    );
    const allies = Array.from(team.entries()).sort((a, b) => a[0] - b[0]);

    const championKeys = Object.keys(dataset.championData);
    const roleGames = new Map<Role, number>();
    for (const role of remainingRoles) {
        let games = 0;
        for (const championKey of Object.keys(
            synergyMatchupDataset.championData,
        )) {
            games += getStats(synergyMatchupDataset, championKey, role).games;
        }
        roleGames.set(role, games);
    }

    const suggestions: Suggestion[] = [];

    for (const championKey of championKeys) {
        if (enemyChampions.has(championKey) || allyChampions.has(championKey))
            continue;

        let championGames: number | undefined = undefined;

        for (const role of remainingRoles) {
            const games = getStats(
                synergyMatchupDataset,
                championKey,
                role,
            ).games;
            if ((games / 30) * 7 < config.minGames) continue;

            const shown = scoreCandidate(
                dataset,
                synergyMatchupDataset,
                allies,
                enemy,
                championKey,
                role,
                priorGames,
                config.ignoreChampionWinrates,
                enemyRoles,
            );
            const measured =
                priorGames === measuredPriorGames
                    ? shown
                    : scoreCandidate(
                          dataset,
                          synergyMatchupDataset,
                          allies,
                          enemy,
                          championKey,
                          role,
                          measuredPriorGames,
                          config.ignoreChampionWinrates,
                          enemyRoles,
                      );

            if (championGames === undefined) {
                championGames = 0;
                for (const otherRole of ROLES) {
                    championGames += getStats(
                        synergyMatchupDataset,
                        championKey,
                        otherRole,
                    ).games;
                }
            }
            const totalRoleGames = roleGames.get(role)!;

            suggestions.push({
                championKey,
                role,
                score: shown.terms.total,
                draftResult: withCandidate(base, allies, role, shown),
                evidence: {
                    own: shown.terms,
                    measured: measured.terms,
                    ...measureCandidate(
                        synergyMatchupDataset,
                        role,
                        games,
                        measured,
                    ),
                    synergy: shown.duos.reduce(
                        (sum, row) => sum + row.rating,
                        0,
                    ),
                    games,
                    roleShare: championGames > 0 ? games / championGames : 0,
                    pickShare: totalRoleGames > 0 ? games / totalRoleGames : 0,
                },
            });
        }
    }

    return suggestions.sort((a, b) => b.score - a.score);
}
