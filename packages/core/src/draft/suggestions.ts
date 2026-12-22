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
import { getStats } from "./utils";

// The terms of a draft total that belong to one candidate, in rating: its
// champion term, its duo terms with the allies already picked and its
// matchup terms with the enemies already picked. Every other term of the
// draft is the same for all candidates of a list.
export type CandidateTerms = {
    // Own strength. 0 when champion win rates are ignored.
    champion: number;
    // Synergy.
    duo: number;
    // Counters.
    matchup: number;
    total: number;
};

export type Suggestion = {
    championKey: string;
    role: Role;
    draftResult: DraftResult;
};

type CandidateScore = {
    // Absent when champion win rates are ignored.
    champion: AnalyzeChampionResult | undefined;
    // One row per ally, in ascending order of the ally's role.
    duos: AnalyzeDuoResult[];
    // One row per enemy, in the order of the enemy map.
    matchups: AnalyzeMatchupResult[];
    terms: CandidateTerms;
};

// A candidate's own terms, computed with the same functions the whole-draft
// analysis uses, so that adding them to the analysis of the draft without the
// candidate gives the analysis of the draft with it.
function scoreCandidate(
    dataset: Dataset,
    fullDataset: Dataset,
    allies: readonly (readonly [Role, string])[],
    enemy: Map<Role, string>,
    championKey: string,
    role: Role,
    priorGames: number,
    ignoreChampionWinrates: boolean,
) {
    const champion = ignoreChampionWinrates
        ? undefined
        : analyzeChampion(dataset, fullDataset, role, championKey, priorGames);

    const duos: AnalyzeDuoResult[] = [];
    let duo = 0;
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
        duo += pair.result.rating;
    }

    const matchups: AnalyzeMatchupResult[] = [];
    let matchup = 0;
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
        matchup += pair.result.rating;
    }

    const championRating = champion?.rating ?? 0;
    return {
        champion,
        duos,
        matchups,
        terms: {
            champion: championRating,
            duo,
            matchup,
            total: championRating + duo + matchup,
        },
    } satisfies CandidateScore;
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
) {
    const remainingRoles = ROLES.filter((role) => !team.has(role));
    const enemyChampions = new Set(enemy.values());
    const allyChampions = new Set(team.values());

    const priorGames = priorGamesByRiskLevel[config.riskLevel];

    // Only the candidate's own terms differ between the rows of a list, so
    // the rest of the draft is analyzed once.
    const base = analyzeDraft(
        dataset,
        synergyMatchupDataset,
        team,
        enemy,
        config,
    );
    const allies = Array.from(team.entries()).sort((a, b) => a[0] - b[0]);

    const suggestions: Suggestion[] = [];

    for (const championKey of Object.keys(dataset.championData)) {
        if (enemyChampions.has(championKey) || allyChampions.has(championKey))
            continue;

        for (const role of remainingRoles) {
            if (
                (getStats(synergyMatchupDataset, championKey, role).games /
                    30) *
                    7 <
                config.minGames
            )
                continue;

            const score = scoreCandidate(
                dataset,
                synergyMatchupDataset,
                allies,
                enemy,
                championKey,
                role,
                priorGames,
                config.ignoreChampionWinrates,
            );

            suggestions.push({
                championKey,
                role,
                draftResult: withCandidate(base, allies, role, score),
            });
        }
    }

    return suggestions.sort(
        (a, b) => b.draftResult.winrate - a.draftResult.winrate,
    );
}
