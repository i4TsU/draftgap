import { defaultChampionRoleData } from "../models/dataset/ChampionRoleData";
import { Dataset } from "../models/dataset/Dataset";
import { Role } from "../models/Role";
import { winrateToRating, ratingToWinrate } from "../rating/ratings";
import { RiskLevel, priorGamesByRiskLevel } from "../risk/risk-level";
import { addStats, averageStats } from "../stats";
import {
    RANK_NEUTRAL_BASE,
    baseRatingShift,
    centredMatchupViews,
    shiftStats,
} from "./rank-offsets";
import { getDuoPriorGames, getMatchupPriorGames } from "./role-pair-priors";
import { getStats } from "./utils";

function safeWinrate(wins: number, games: number) {
    return games > 0 ? wins / games : 0.5;
}

export type DraftResult = {
    allyChampionRating: AnalyzeChampionsResult;
    enemyChampionRating: AnalyzeChampionsResult;
    allyDuoRating: AnalyzeDuosResult;
    enemyDuoRating: AnalyzeDuosResult;
    matchupRating: AnalyzeMatchupsResult;

    totalRating: number;
    winrate: number;
};

export interface AnalyzeDraftConfig {
    ignoreChampionWinrates: boolean;
    riskLevel: RiskLevel;
    minGames: number;
}

export function analyzeDraft(
    dataset: Dataset,
    fullDataset: Dataset,
    team: Map<Role, string>,
    enemy: Map<Role, string>,
    config: AnalyzeDraftConfig,
): DraftResult {
    const priorGames = priorGamesByRiskLevel[config.riskLevel];

    const allyChampionRating = !config.ignoreChampionWinrates
        ? analyzeChampions(dataset, fullDataset, team, priorGames)
        : { totalRating: 0, winrate: 0, championResults: [] };
    const enemyChampionRating = !config.ignoreChampionWinrates
        ? analyzeChampions(dataset, fullDataset, enemy, priorGames)
        : { totalRating: 0, winrate: 0, championResults: [] };

    const allyDuoRating = analyzeDuos(fullDataset, team, priorGames);
    const enemyDuoRating = analyzeDuos(fullDataset, enemy, priorGames);
    const matchupRating = analyzeMatchups(fullDataset, team, enemy, priorGames);

    const totalRating =
        allyChampionRating.totalRating +
        allyDuoRating.totalRating +
        matchupRating.totalRating -
        enemyChampionRating.totalRating -
        enemyDuoRating.totalRating;

    const winrate = ratingToWinrate(totalRating);

    return {
        allyChampionRating,
        enemyChampionRating,
        allyDuoRating,
        enemyDuoRating,
        matchupRating,
        totalRating,
        winrate,
    };
}

export type AnalyzeChampionResult = {
    role: Role;
    championKey: string;
    rating: number;
    wins: number;
    games: number;
};

export type AnalyzeChampionsResult = {
    championResults: AnalyzeChampionResult[];
    totalRating: number;
};

export function analyzeChampions(
    dataset: Dataset,
    synergyMatchupDataset: Dataset,
    team: Map<Role, string>,
    priorGames: number,
): AnalyzeChampionsResult {
    const championResults: AnalyzeChampionResult[] = [];
    let totalRating = 0;

    for (const [role, championKey] of team) {
        const championResult = analyzeChampion(
            dataset,
            synergyMatchupDataset,
            role,
            championKey,
            priorGames,
        );

        championResults.push(championResult);
        totalRating += championResult.rating;
    }

    return {
        championResults,
        totalRating,
    };
}

// neutralBase is a parameter only so tests can exercise both settings; the
// app always runs on RANK_NEUTRAL_BASE.
export function analyzeChampion(
    dataset: Dataset,
    fullDataset: Dataset,
    role: Role,
    championKey: string,
    priorGames: number,
    neutralBase = RANK_NEUTRAL_BASE,
) {
    // Zero unless the neutral base is on and the 30-day dataset has offsets.
    const baseShift = baseRatingShift(
        fullDataset,
        championKey,
        role,
        neutralBase,
    );

    // Get stats for this patch
    const championData = dataset.championData[championKey];
    const roleData = shiftStats(championData.statsByRole[role], baseShift);

    // Get stats for the full dataset (30days)
    const fullChampionData = fullDataset.championData[championKey] ?? {
        ...championData,
        statsByRole: {
            0: defaultChampionRoleData(),
            1: defaultChampionRoleData(),
            2: defaultChampionRoleData(),
            3: defaultChampionRoleData(),
            4: defaultChampionRoleData(),
        },
    };
    const fullChampionRoleData = shiftStats(
        fullChampionData.statsByRole[role],
        baseShift,
    );
    const fullChampionRoleWinrate =
        fullChampionRoleData.games === 0
            ? 0.5
            : fullChampionRoleData.wins / fullChampionRoleData.games;

    const stats = addStats(
        {
            wins: roleData.wins,
            games: roleData.games,
        },
        // Scale prior stats by winrate of expected rating, as we expect the champion to have a similar winrate to the expected rating
        // We estimate the expected rating to be the rank winrate
        {
            wins: priorGames * fullChampionRoleWinrate,
            games: priorGames,
        },
        // TOOD: if 30 days has no games, add other prior games
    );

    const rating = winrateToRating(safeWinrate(stats.wins, stats.games));

    return {
        role,
        championKey,
        rating,
        wins: roleData.wins,
        games: roleData.games,
    };
}

export type AnalyzeDuoResult = {
    roleA: Role;
    championKeyA: string;
    roleB: Role;
    championKeyB: string;
    rating: number;
    wins: number;
    games: number;
};

export type AnalyzeDuosResult = {
    duoResults: AnalyzeDuoResult[];
    totalRating: number;
};

export function analyzeDuos(
    dataset: Dataset,
    team: Map<Role, string>,
    priorGames: number,
    neutralBase = RANK_NEUTRAL_BASE,
): AnalyzeDuosResult {
    const teamEntries = Array.from(team.entries()).sort((a, b) => a[0] - b[0]);

    const duoResults: AnalyzeDuoResult[] = [];
    let totalRating = 0;

    for (let i = 0; i < teamEntries.length; i++) {
        for (let j = i + 1; j < teamEntries.length; j++) {
            const [role, championKey] = teamEntries[i];
            const [role2, championKey2] = teamEntries[j];
            const roleStats = getStats(dataset, championKey, role);
            const champion2RoleStats = getStats(dataset, championKey2, role2);
            // Zero unless the neutral base is on and the dataset has
            // offsets. The duo tables carry no view offset of their own, so
            // both views only follow the base ratings.
            const baseShift =
                baseRatingShift(dataset, championKey, role, neutralBase) +
                baseRatingShift(dataset, championKey2, role2, neutralBase);
            const expectedRating =
                winrateToRating(
                    roleStats.games === 0
                        ? 0.5
                        : roleStats.wins / roleStats.games,
                ) +
                winrateToRating(
                    champion2RoleStats.games === 0
                        ? 0.5
                        : champion2RoleStats.wins / champion2RoleStats.games,
                ) +
                baseShift;
            const expectedWinrate = ratingToWinrate(expectedRating);

            const duoStats = shiftStats(
                getStats(
                    dataset,
                    championKey,
                    role,
                    "duo",
                    role2,
                    championKey2,
                ),
                baseShift,
            );
            const champion2DuoStats = shiftStats(
                getStats(
                    dataset,
                    championKey2,
                    role2,
                    "duo",
                    role,
                    championKey,
                ),
                baseShift,
            );
            const combinedStats = averageStats(duoStats, champion2DuoStats);

            const duoPriorGames = getDuoPriorGames(role, role2, priorGames);
            const adjustedStats = addStats(combinedStats, {
                wins: duoPriorGames * expectedWinrate,
                games: duoPriorGames,
            });
            const winrate = adjustedStats.wins / adjustedStats.games;

            const actualRating = winrateToRating(winrate);
            const rating = actualRating - expectedRating;

            duoResults.push({
                roleA: role,
                championKeyA: championKey,
                roleB: role2,
                championKeyB: championKey2,
                rating,
                wins:
                    ratingToWinrate(
                        winrateToRating(
                            safeWinrate(
                                combinedStats.wins,
                                combinedStats.games,
                            ),
                        ) - expectedRating,
                    ) * combinedStats.games,
                games: combinedStats.games,
            });
            totalRating += rating;
        }
    }

    return {
        duoResults,
        totalRating,
    };
}

export type AnalyzeMatchupResult = {
    roleA: Role;
    championKeyA: string;
    roleB: Role;
    championKeyB: string;
    // Contribution to the draft total. It depends only on this pair, so rows
    // add up the same way in every table and filtered view.
    rating: number;
    wins: number;
    games: number;
};

export type AnalyzeMatchupsResult = {
    matchupResults: AnalyzeMatchupResult[];
    totalRating: number;
};

export function analyzeMatchups(
    dataset: Dataset,
    team: Map<Role, string>,
    enemy: Map<Role, string>,
    priorGames: number,
    neutralBase = RANK_NEUTRAL_BASE,
): AnalyzeMatchupsResult {
    const matchupResults: AnalyzeMatchupResult[] = [];
    // With rank offsets the two page views are centred before they are
    // averaged, and the prior is the one measured on centred views. Without
    // them nothing below differs from the uncorrected analysis.
    const centred = dataset.rankOffsets !== undefined;

    for (const [allyRole, allyChampionKey] of team) {
        for (const [enemyRole, enemyChampionKey] of enemy) {
            const roleStats = getStats(dataset, allyChampionKey, allyRole);
            const enemyRoleStats = getStats(
                dataset,
                enemyChampionKey,
                enemyRole,
            );

            const expectedRating =
                winrateToRating(
                    roleStats.games === 0
                        ? 0.5
                        : roleStats.wins / roleStats.games,
                ) -
                winrateToRating(
                    enemyRoleStats.games === 0
                        ? 0.5
                        : enemyRoleStats.wins / enemyRoleStats.games,
                ) +
                baseRatingShift(
                    dataset,
                    allyChampionKey,
                    allyRole,
                    neutralBase,
                ) -
                baseRatingShift(
                    dataset,
                    enemyChampionKey,
                    enemyRole,
                    neutralBase,
                );
            const expectedWinrate = ratingToWinrate(expectedRating);

            const { ally: matchupStats, enemy: enemyMatchupStats } =
                centredMatchupViews(
                    dataset,
                    allyChampionKey,
                    allyRole,
                    enemyRole,
                    enemyChampionKey,
                    neutralBase,
                );
            const enemyLosses =
                enemyMatchupStats.games - enemyMatchupStats.wins;

            const wins = (matchupStats.wins + enemyLosses) / 2;
            const games = (matchupStats.games + enemyMatchupStats.games) / 2;

            // Role pairs with more real signal (lanes, the 2v2 bot lane) have
            // a smaller measured prior and keep more of their deviation.
            const matchupPriorGames = getMatchupPriorGames(
                allyRole,
                enemyRole,
                priorGames,
                centred,
            );
            const adjustedStats = addStats(
                {
                    wins,
                    games,
                },
                {
                    wins: matchupPriorGames * expectedWinrate,
                    games: matchupPriorGames,
                },
            );
            const winrate = safeWinrate(
                adjustedStats.wins,
                adjustedStats.games,
            );

            const actualRating = winrateToRating(winrate);
            const rating = actualRating - expectedRating;

            matchupResults.push({
                roleA: allyRole,
                championKeyA: allyChampionKey,
                roleB: enemyRole,
                championKeyB: enemyChampionKey,
                rating,
                wins:
                    ratingToWinrate(
                        winrateToRating(safeWinrate(wins, games)) -
                            expectedRating,
                    ) * games,
                games,
            });
        }
    }

    const totalRating = sumMatchupRatings(matchupResults);

    return {
        matchupResults,
        totalRating,
    };
}

export function sumMatchupRatings(results: readonly AnalyzeMatchupResult[]) {
    return results.reduce((total, result) => total + result.rating, 0);
}
