/*
Champion-specific rank bias in the matchup tables, and its removal.

The hosted dataset is built from Emerald+ pages. A champion's own page counts
its Emerald+ players; the pages of its opponents count it as played by anyone
in an Emerald+ player's game. The dataset pipeline removes the average
difference between those two populations (removeRankBias), and the analysis
averages the two page views of a matchup, which cancels the rest only when
both champions have the same difference. They do not: per champion-role the
two views disagree by a constant (the "offset", sd about 0.8 percentage points
of win rate, largest about 3). Left in, half of a candidate's offset lands in
every one of its matchup terms, whoever the enemies are.

That account of the cause, who plays the champion, is not settled. It would
put the same constant, with the opposite sign, into the duo tables, and they
have none: on the same dataset the two views of a duo cell agree as well as
the centred matchup views do (0.372 against 0.375 for lane pairs and 0.367 for
cross-role pairs, where the stored matchup views give 0.746 and 0.747; part 3
of apps/dataset/src/draft-model-check.ts prints these). A rank label that
follows recent results would give this pattern: it favours the page's own
champion in a matchup and both champions of a duo alike. The fit and the
removal are the same whichever it is.

fitRankOffsets measures that constant from the dataset itself, and the
analysis removes it from each view when the dataset carries the result
(Dataset.rankOffsets). The fit reads the whole matchup table once, so it
belongs in a worker or other background step, not in UI code; its result is
plain data.

All numbers here were measured on 2026-12-22 on the hosted 30-day dataset v5
dated 2026-12-21 (patch 16.24.1, 173 champions). That dataset is Emerald+ and
has no tier choice. Lolalytics' own all-ranks pages report no difference
between the two views (checked on 24 pages), so the offsets are a property of
the rank filter, not of the champions.
*/
import { Dataset } from "../models/dataset/Dataset";
import type { RankOffsets } from "../models/dataset/RankOffsets";
import { Role, ROLES } from "../models/Role";
import { ratingToWinrate, winrateToRating } from "../rating/ratings";
import { getStats } from "./utils";

export type { RankOffsets };

// Which base win rate the champion term uses once offsets are present.
// false: the champion's own page, as before (only the matchup views are
// centred). true: the rank-neutral rate halfway between the champion's own
// page and its opponents' pages (own rating - offset / 2), with every pair
// expectation rebuilt on it. This changes champion ratings at every stage of
// the draft. It stays off: which base is right depends on the cause of the
// offset, which is not settled (see above), and nothing measured so far shows
// that the neutral base predicts better.
export const RANK_NEUTRAL_BASE = false;

// A fitted offset is shrunk by games / (games + OFFSET_PRIOR_GAMES), the
// champion-role's own 30-day games. The data do not pin this down. Two
// measurements on the dataset named above (692 champion-roles of 173
// champions): the spread of fitted offsets against volume gives 2800 (90%
// interval 1700 to 4400, resampling champions); the agreement of the two page
// views after centring gives about 1300 to 1900. The larger value is used
// because it corrects thinly played champion-roles less. The choice hardly
// shows: at 1300, 2800 or 5000 the top suggestion changes in the same share
// of sampled draft states to within two percentage points.
export const OFFSET_PRIOR_GAMES = 2800;

// No offset is fitted for a champion-role with fewer 30-day games than this.
// Not measured: a floor so that nothing is fitted on a handful of cells. At
// the floor the shrinkage above already leaves 15% of the fitted value, and
// champion-roles below it hold 0.06% of all games.
export const MIN_OFFSET_GAMES = 500;

// Stored in the result. Bump when the fit or one of its constants changes, so
// cached offsets from an older build are refitted.
export const RANK_OFFSETS_FIT_VERSION = 1;

const RATING_PER_LOGIT = 400 / Math.LN10;
const MAX_NEWTON_STEPS = 20;
const NEWTON_TOLERANCE = 1e-6; // rating points

// For champion X in role rx, the offset c solves
//     sum over pages P of  n_P(X) * winrate(r_P - r_X + c)  =  sum of wins_P(X)
// where n_P(X), wins_P(X) are P's matchup cell against X and r is the rating
// of a champion's own 30-day win rate. c > 0: the other pages beat X more
// often than X's own page predicts.
//
// Returns undefined when nothing could be fitted (no matchup tables, or no
// champion-role with enough games), so that the caller attaches nothing and
// the analysis stays on its uncorrected path.
export function fitRankOffsets(fullDataset: Dataset) {
    const championKeys = Object.keys(fullDataset.championData);
    const roleCount = ROLES.length;

    // Own-page games and win rate (as a logit) per champion-role.
    const games = new Float64Array(championKeys.length * roleCount);
    const baseLogit = new Float64Array(championKeys.length * roleCount);
    for (let i = 0; i < championKeys.length; i++) {
        for (const role of ROLES) {
            const stats = getStats(fullDataset, championKeys[i]!, role);
            const index = i * roleCount + role;
            games[index] = stats.games;
            baseLogit[index] =
                stats.games > 0
                    ? winrateToRating(stats.wins / stats.games) /
                      RATING_PER_LOGIT
                    : 0;
        }
    }

    // One read of the matchup table, page by page (the order in which the
    // object form of the dataset is cheapest to walk), into a flat table that
    // is contiguous per champion-role the cells are about.
    const slots = games.length;
    const cellGames = new Float64Array(slots * slots);
    const cellWins = new Float64Array(slots);
    const cellTotal = new Float64Array(slots);
    try {
        for (let p = 0; p < championKeys.length; p++) {
            const pageChampionKey = championKeys[p]!;
            for (const pageRole of ROLES) {
                const pageIndex = p * roleCount + pageRole;
                if (games[pageIndex] === 0) continue;
                for (const role of ROLES) {
                    for (let x = 0; x < championKeys.length; x++) {
                        if (x === p) continue;
                        const ownIndex = x * roleCount + role;
                        if (games[ownIndex]! < MIN_OFFSET_GAMES) continue;
                        const cell = getStats(
                            fullDataset,
                            pageChampionKey,
                            pageRole,
                            "matchup",
                            role,
                            championKeys[x]!,
                        );
                        if (!(cell.games > 0)) continue;
                        cellGames[ownIndex * slots + pageIndex] = cell.games;
                        cellWins[ownIndex]! += cell.wins;
                        cellTotal[ownIndex]! += cell.games;
                    }
                }
            }
        }
    } catch {
        // A dataset without matchup tables (the current-patch dataset is
        // published without them) cannot be fitted.
        return undefined;
    }

    const byChampion: RankOffsets["byChampion"] = {};
    let fitted = 0;
    for (let x = 0; x < championKeys.length; x++) {
        const offsets = ROLES.map(() => 0);
        byChampion[championKeys[x]!] = offsets;

        for (const role of ROLES) {
            const ownIndex = x * roleCount + role;
            const ownGames = games[ownIndex]!;
            if (ownGames < MIN_OFFSET_GAMES) continue;
            // No cells, or wins the equation has no finite solution for.
            const wins = cellWins[ownIndex]!;
            if (!(wins > 0 && wins < cellTotal[ownIndex]!)) continue;

            const row = ownIndex * slots;
            const ownLogit = baseLogit[ownIndex]!;

            // Newton's method from 0; the offset is small, so a few steps do.
            let offset = 0;
            for (let step = 0; step < MAX_NEWTON_STEPS; step++) {
                let value = -wins;
                let slope = 0;
                for (let page = 0; page < slots; page++) {
                    const n = cellGames[row + page]!;
                    if (n === 0) continue;
                    const p =
                        1 /
                        (1 + Math.exp(ownLogit - baseLogit[page]! - offset));
                    value += n * p;
                    slope += n * p * (1 - p);
                }
                if (!(slope > 0)) break;
                const change = value / slope;
                offset -= change;
                if (Math.abs(change) * RATING_PER_LOGIT < NEWTON_TOLERANCE)
                    break;
            }
            if (!Number.isFinite(offset)) continue;

            offsets[role] =
                (offset * RATING_PER_LOGIT * ownGames) /
                (ownGames + OFFSET_PRIOR_GAMES);
            fitted++;
        }
    }
    if (fitted === 0) return undefined;

    return {
        version: fullDataset.version,
        date: fullDataset.date,
        fit: RANK_OFFSETS_FIT_VERSION,
        byChampion,
    } satisfies RankOffsets;
}

// Whether offsets were fitted on this dataset by this version of the fit.
export function rankOffsetsMatchDataset(
    dataset: Dataset,
    offsets: RankOffsets,
) {
    return (
        offsets.fit === RANK_OFFSETS_FIT_VERSION &&
        offsets.version === dataset.version &&
        offsets.date === dataset.date
    );
}

// The dataset with offsets attached, as a shallow copy. Offsets fitted on
// another dataset, or by another version of the fit, are not attached.
export function withRankOffsets(
    dataset: Dataset,
    offsets: RankOffsets | undefined,
) {
    if (!offsets || !rankOffsetsMatchDataset(dataset, offsets)) return dataset;
    return { ...dataset, rankOffsets: offsets };
}

export function getRankOffset(
    dataset: Dataset,
    championKey: string,
    role: Role,
) {
    return dataset.rankOffsets?.byChampion[championKey]?.[role] ?? 0;
}

// The same games with the win rate moved by ratingShift.
export function shiftStats(
    stats: { wins: number; games: number },
    ratingShift: number,
) {
    if (ratingShift === 0 || stats.games === 0) return stats;
    return {
        wins:
            stats.games *
            ratingToWinrate(
                winrateToRating(stats.wins / stats.games) + ratingShift,
            ),
        games: stats.games,
    };
}

// What is added to a champion's own-page rating to get the base rating the
// analysis builds on: nothing, or minus half its offset for the neutral base.
export function baseRatingShift(
    dataset: Dataset,
    championKey: string,
    role: Role,
    neutralBase = RANK_NEUTRAL_BASE,
) {
    return neutralBase ? -0.5 * getRankOffset(dataset, championKey, role) : 0;
}

// The two page views of a matchup with the view offsets removed: the ally
// page's cell (the ally's wins) and the enemy page's cell (the enemy's wins).
// On the ally's page the enemy is "anyone", so that view carries the enemy's
// offset, and the other way round. For the neutral base both views are
// re-expressed against the shifted base ratings, which leaves the deviation
// from the expectation the same. Without offsets the stored cells come back
// untouched.
export function centredMatchupViews(
    dataset: Dataset,
    allyChampionKey: string,
    allyRole: Role,
    enemyRole: Role,
    enemyChampionKey: string,
    neutralBase = RANK_NEUTRAL_BASE,
) {
    const ally = getStats(
        dataset,
        allyChampionKey,
        allyRole,
        "matchup",
        enemyRole,
        enemyChampionKey,
    );
    const enemy = getStats(
        dataset,
        enemyChampionKey,
        enemyRole,
        "matchup",
        allyRole,
        allyChampionKey,
    );
    if (!dataset.rankOffsets) return { ally, enemy };

    const allyOffset = getRankOffset(dataset, allyChampionKey, allyRole);
    const enemyOffset = getRankOffset(dataset, enemyChampionKey, enemyRole);
    const half = neutralBase ? 0.5 : 0;
    return {
        ally: shiftStats(ally, -(1 - half) * enemyOffset - half * allyOffset),
        enemy: shiftStats(enemy, -(1 - half) * allyOffset - half * enemyOffset),
    };
}
