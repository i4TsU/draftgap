/*
Measuring code shared by role-pair-priors.ts (prints the prior tables) and
draft-model-check.ts (prints the draft model's assumptions against a dataset).
Importing this module runs nothing.

Pair cells are read the way the draft analysis reads them: through getStats,
and for matchups through centredMatchupViews, so a dataset that carries rank
offsets (withRankOffsets) is measured with its matchup views centred and a
dataset without them is measured as stored.
*/
import {
    DATASET_VERSION,
    type Dataset,
} from "@draftgap/core/src/models/dataset/Dataset";
import { ROLES, type Role } from "@draftgap/core/src/models/Role";
import { centredMatchupViews } from "@draftgap/core/src/draft/rank-offsets";
import { rolePairKey } from "@draftgap/core/src/draft/role-pair-priors";
import { getStats } from "@draftgap/core/src/draft/utils";
import { winrateToRating } from "@draftgap/core/src/rating/ratings";

export const MIN_CELL_GAMES = 100;
export const RATING_PER_LOGIT = 400 / Math.LN10;
// Rating points per percentage point of win rate, at 50%.
export const RATING_PER_PP = RATING_PER_LOGIT * 0.04;
export const ROLE_NAMES = [
    "Top",
    "Jungle",
    "Middle",
    "Bottom",
    "Support",
] as const;

export type Kind = "matchup" | "synergy";
export type Cell = {
    championKey: string;
    otherChampionKey: string;
    deviation: number;
    variance: number;
    // Mean games of the two page views, and the two views' win rates for the
    // first champion (for a matchup, the second page's view is 1 - its rate).
    games: number;
    winrate: number;
    otherViewWinrate: number;
    viewGames: [number, number];
    expectedWinrate: number;
};
export type PairStats = { cells: number; tau: number; priorGames: number };

export async function loadDataset(
    path: string | undefined,
    name: "30-days" | "current-patch" = "30-days",
) {
    if (path) {
        return (await Bun.file(path).json()) as Dataset;
    }
    const url = `https://bucket.draftgap.com/datasets/v${DATASET_VERSION}/${name}.json`;
    console.error(`Downloading ${url}`);
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Download failed: ${response.status}`);
    }
    return (await response.json()) as Dataset;
}

// The current-patch dataset is published without pair tables; reading a pair
// from it throws. Both scripts need the 30-day dataset.
export function hasPairTables(dataset: Dataset) {
    const championKey = Object.keys(dataset.championData)[0];
    if (championKey === undefined) return false;
    try {
        getStats(dataset, championKey, 0, "matchup", 0, championKey);
        getStats(dataset, championKey, 0, "duo", 1, championKey);
        return true;
    } catch {
        return false;
    }
}

export function championRating(
    dataset: Dataset,
    championKey: string,
    role: Role,
) {
    const stats = getStats(dataset, championKey, role);
    if (stats.games === 0) return 0;
    return winrateToRating(stats.wins / stats.games);
}

export function pairViews(
    dataset: Dataset,
    kind: Kind,
    championKey: string,
    role: Role,
    otherRole: Role,
    otherChampionKey: string,
) {
    if (kind === "matchup") {
        const views = centredMatchupViews(
            dataset,
            championKey,
            role,
            otherRole,
            otherChampionKey,
            false,
        );
        return { a: views.ally, b: views.enemy };
    }
    return {
        a: getStats(
            dataset,
            championKey,
            role,
            "duo",
            otherRole,
            otherChampionKey,
        ),
        b: getStats(
            dataset,
            otherChampionKey,
            otherRole,
            "duo",
            role,
            championKey,
        ),
    };
}

// Every matchup and duo cell once (the two page views averaged as the draft
// analysis does), grouped by role pair.
export function collectCells(
    dataset: Dataset,
    kind: Kind,
    minCellGames = MIN_CELL_GAMES,
) {
    const cellsByPair = new Map<string, Cell[]>();
    const championKeys = Object.keys(dataset.championData);

    for (let i = 0; i < championKeys.length; i++) {
        const championKey = championKeys[i]!;
        for (let j = i + 1; j < championKeys.length; j++) {
            const otherChampionKey = championKeys[j]!;
            for (const role of ROLES) {
                for (const otherRole of ROLES) {
                    if (kind === "synergy" && otherRole === role) continue;
                    const { a, b } = pairViews(
                        dataset,
                        kind,
                        championKey,
                        role,
                        otherRole,
                        otherChampionKey,
                    );
                    const n = Math.max(a.games, b.games);
                    if (n < minCellGames) continue;

                    const ratingA = championRating(dataset, championKey, role);
                    const ratingB = championRating(
                        dataset,
                        otherChampionKey,
                        otherRole,
                    );
                    const games = (a.games + b.games) / 2;
                    const wins =
                        kind === "matchup"
                            ? (a.wins + b.games - b.wins) / 2
                            : (a.wins + b.wins) / 2;
                    const expected =
                        kind === "matchup"
                            ? ratingA - ratingB
                            : ratingA + ratingB;
                    const expectedWinrate =
                        1 / (1 + Math.exp(-expected / RATING_PER_LOGIT));
                    const otherWinrate =
                        b.games > 0 ? b.wins / b.games : Number.NaN;

                    const key = rolePairKey(role, otherRole);
                    const cells = cellsByPair.get(key) ?? [];
                    cells.push({
                        championKey,
                        otherChampionKey,
                        deviation: winrateToRating(wins / games) - expected,
                        variance:
                            RATING_PER_LOGIT ** 2 /
                            (n * expectedWinrate * (1 - expectedWinrate)),
                        games,
                        winrate: a.games > 0 ? a.wins / a.games : Number.NaN,
                        otherViewWinrate:
                            kind === "matchup"
                                ? 1 - otherWinrate
                                : otherWinrate,
                        viewGames: [a.games, b.games],
                        expectedWinrate,
                    });
                    cellsByPair.set(key, cells);
                }
            }
        }
    }

    return cellsByPair;
}

// DerSimonian-Laird estimate of the between-cell spread, in rating points.
// multiplicity(cell) counts a cell that many times (for resampling).
export function randomEffectsTau(
    cells: Cell[],
    multiplicity?: (cell: Cell) => number,
) {
    let count = 0;
    let sumWeights = 0;
    let sumSquaredWeights = 0;
    let weightedSum = 0;
    for (const cell of cells) {
        const times = multiplicity ? multiplicity(cell) : 1;
        if (times === 0) continue;
        const weight = 1 / cell.variance;
        count += times;
        sumWeights += times * weight;
        sumSquaredWeights += times * weight * weight;
        weightedSum += times * weight * cell.deviation;
    }
    if (count < 2) return 0;
    const mean = weightedSum / sumWeights;
    let q = 0;
    for (const cell of cells) {
        const times = multiplicity ? multiplicity(cell) : 1;
        if (times === 0) continue;
        q += (times * (cell.deviation - mean) ** 2) / cell.variance;
    }
    const tauSquared =
        (q - (count - 1)) / (sumWeights - sumSquaredWeights / sumWeights);
    return Math.sqrt(Math.max(0, tauSquared));
}

// A role pair with no measurable spread (tau clamped to 0) would give an
// infinite prior, and an infinite entry in the table turns every rating that
// reads it into NaN. Cap it: at this strength the pair is shrunk to ~nothing.
export const MAX_PRIOR_GAMES = 100_000;

export function priorGamesFromTau(tau: number) {
    const tauWinrate = (tau / RATING_PER_LOGIT) * 0.25;
    return tauWinrate > 0
        ? Math.min(MAX_PRIOR_GAMES, 0.25 / tauWinrate ** 2)
        : MAX_PRIOR_GAMES;
}

export function roundSignificant(value: number, digits: number) {
    if (!Number.isFinite(value) || value <= 0) return value;
    const magnitude = 10 ** (Math.floor(Math.log10(value)) - digits + 1);
    return Math.round(value / magnitude) * magnitude;
}

export function measure(cellsByPair: Map<string, Cell[]>) {
    const result = new Map<string, PairStats>();
    for (const [key, cells] of cellsByPair) {
        const tau = randomEffectsTau(cells);
        result.set(key, {
            cells: cells.length,
            tau,
            priorGames: priorGamesFromTau(tau),
        });
    }
    return result;
}

// Small deterministic generator (mulberry32), so reruns print the same
// intervals.
export function seededRandom(seed: number) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function quantile(sorted: number[], q: number) {
    if (sorted.length === 0) return Number.NaN;
    const position = (sorted.length - 1) * q;
    const low = Math.floor(position);
    const high = Math.ceil(position);
    return sorted[low]! + (sorted[high]! - sorted[low]!) * (position - low);
}

// 90% interval of the prior games of each role pair. Cells of one champion
// share games (and a champion's whole page shares its players), so champions
// are resampled, not cells: a cell counts once for every time both of its
// champions were drawn. This holds any rank offsets fixed and so is still a
// lower bound on the real uncertainty.
export function bootstrapPriorGames(
    cellsByPair: Map<string, Cell[]>,
    championKeys: string[],
    rounds: number,
    random: () => number,
) {
    const draws = new Map<string, number[]>();
    for (const key of cellsByPair.keys()) draws.set(key, []);

    for (let round = 0; round < rounds; round++) {
        const times = new Map<string, number>();
        for (let i = 0; i < championKeys.length; i++) {
            const key =
                championKeys[Math.floor(random() * championKeys.length)]!;
            times.set(key, (times.get(key) ?? 0) + 1);
        }
        const multiplicity = (cell: Cell) =>
            (times.get(cell.championKey) ?? 0) *
            (times.get(cell.otherChampionKey) ?? 0);
        for (const [key, cells] of cellsByPair) {
            draws
                .get(key)!
                .push(priorGamesFromTau(randomEffectsTau(cells, multiplicity)));
        }
    }

    const intervals = new Map<string, [number, number]>();
    for (const [key, values] of draws) {
        values.sort((a, b) => a - b);
        intervals.set(key, [quantile(values, 0.05), quantile(values, 0.95)]);
    }
    return intervals;
}
