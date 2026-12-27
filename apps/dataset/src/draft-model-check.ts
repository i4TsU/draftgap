/*
Prints the draft model's assumptions against a 30-day dataset. It changes no
files, is not part of the dataset build or publish, and has no pass or fail:
it reports distributions, so that a drift in the data (or in the analysis) is
visible before it reaches the suggestions.

What the additive model in packages/core/src/draft/analysis.ts assumes, and
what is printed for each:
1. Pair cells are centred: the games-weighted mean win rate of all matchup
   cells, and of all duo cells, is 50%.
2. A page agrees with itself: a champion-role's pair tables against each other
   role cover its games and add up to its base win rate.
3. A matchup term is a deviation from base rates, so a champion's mean matchup
   total against average enemies is zero. The champion-specific rank offsets
   (packages/core/src/draft/rank-offsets.ts) break this on the stored views;
   printed are the offsets, how well the two page views of a cell agree, and
   the mean matchup total per champion-role, before and after the correction.
   Some champion-roles stay away from zero after it (a champion picked mostly
   into opponents it does well against has a same-lane table that does not
   average to its base rate); they are listed for information.
4. The role-pair priors in packages/core/src/draft/role-pair-priors.ts are the
   measured spread of real pair effects: measured again here, next to the
   committed tables.
5. The current patch drifts little from the 30-day window: the spread of
   (current patch - rest of window) win rates per champion-role, next to the
   prior the champion term uses. Needs the current-patch dataset.

Offsets are fitted with core's fitRankOffsets and applied through core's
centredMatchupViews and analyzeMatchups, so this check measures what the app
computes.

Run:
    bun run apps/dataset/src/draft-model-check.ts [path/to/30-days.json]
        [--current path/to/current-patch.json] [--bootstrap N]
Without a path it downloads the published datasets. With a path and no
--current, part 5 is skipped. --bootstrap N adds 90% intervals to part 4 by
resampling champions N times (about 0.1 s per resample); cells of one champion
share games, so cells are not resampled.
*/
import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import { ROLES, type Role } from "@draftgap/core/src/models/Role";
import { analyzeMatchups } from "@draftgap/core/src/draft/analysis";
import {
    MIN_OFFSET_GAMES,
    OFFSET_PRIOR_GAMES,
    RANK_NEUTRAL_BASE,
    fitRankOffsets,
    getRankOffset,
    withRankOffsets,
} from "@draftgap/core/src/draft/rank-offsets";
import {
    CENTRED_MATCHUP_PRIOR_GAMES,
    DUO_PRIOR_GAMES,
    MATCHUP_PRIOR_GAMES,
    type RolePairKey,
} from "@draftgap/core/src/draft/role-pair-priors";
import { getStats } from "@draftgap/core/src/draft/utils";
import { priorGamesByRiskLevel } from "@draftgap/core/src/risk/risk-level";
import {
    RATING_PER_PP,
    ROLE_NAMES,
    bootstrapPriorGames,
    collectCells,
    hasPairTables,
    loadDataset,
    measure,
    quantile,
    seededRandom,
    type Cell,
    type Kind,
} from "./pair-measure";

// Champion-roles the app suggests at its default setting: 1,000 games a week.
const SUGGESTED_MIN_GAMES = (1000 / 7) * 30;
const HIGH_VOLUME_GAMES = 100_000;
const VIEW_MIN_GAMES = 300;

type ChampionRole = { championKey: string; role: Role; games: number };

function mean(values: number[]) {
    return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function standardDeviation(values: number[]) {
    if (values.length < 2) return Number.NaN;
    const center = mean(values);
    return Math.sqrt(
        values.reduce((sum, value) => sum + (value - center) ** 2, 0) /
            (values.length - 1),
    );
}

function sorted(values: number[]) {
    return [...values].sort((a, b) => a - b);
}

function fixed(value: number, digits = 2) {
    return Number.isFinite(value) ? value.toFixed(digits) : String(value);
}

function championRoles(dataset: Dataset, minGames: number) {
    const result: ChampionRole[] = [];
    for (const championKey of Object.keys(dataset.championData)) {
        for (const role of ROLES) {
            const games = getStats(dataset, championKey, role).games;
            if (games > 0 && games >= minGames) {
                result.push({ championKey, role, games });
            }
        }
    }
    return result;
}

function label(dataset: Dataset, championKey: string, role: Role) {
    const name = dataset.championData[championKey]?.name ?? championKey;
    return `${name} ${ROLE_NAMES[role].toLowerCase()}`;
}

function pairStats(
    dataset: Dataset,
    kind: Kind,
    championKey: string,
    role: Role,
    otherRole: Role,
    otherChampionKey: string,
) {
    return kind === "matchup"
        ? getStats(
              dataset,
              championKey,
              role,
              "matchup",
              otherRole,
              otherChampionKey,
          )
        : getStats(
              dataset,
              championKey,
              role,
              "duo",
              otherRole,
              otherChampionKey,
          );
}

// Parts 1 and 2 in one walk over every stored (directed) pair cell.
function printCentringAndPages(dataset: Dataset) {
    const championKeys = Object.keys(dataset.championData);
    console.log("1. Centring of pair cells (assumed 50%)");
    const pageLines: string[] = [];

    for (const kind of ["matchup", "synergy"] as const) {
        let totalGames = 0;
        let totalWins = 0;
        const coverage: number[] = [];
        const difference: number[] = [];

        for (const championKey of championKeys) {
            for (const role of ROLES) {
                const base = getStats(dataset, championKey, role);
                for (const otherRole of ROLES) {
                    if (kind === "synergy" && otherRole === role) continue;
                    let games = 0;
                    let wins = 0;
                    for (const otherChampionKey of championKeys) {
                        if (otherChampionKey === championKey) continue;
                        const cell = pairStats(
                            dataset,
                            kind,
                            championKey,
                            role,
                            otherRole,
                            otherChampionKey,
                        );
                        games += cell.games;
                        wins += cell.wins;
                    }
                    totalGames += games;
                    totalWins += wins;
                    if (base.games >= SUGGESTED_MIN_GAMES && games > 0) {
                        coverage.push(games / base.games);
                        difference.push(
                            Math.abs(wins / games - base.wins / base.games) *
                                100,
                        );
                    }
                }
            }
        }

        const name = kind === "matchup" ? "matchup" : "duo";
        console.log(
            `   ${name} cells: ${totalGames} games, mean win rate ${fixed((totalWins / totalGames) * 100, 3)}%`,
        );
        const cover = sorted(coverage);
        const diff = sorted(difference);
        pageLines.push(
            `   ${name} tables, ${cover.length} (champion-role, other role) tables: games covered min ${fixed(cover[0]!, 3)} median ${fixed(quantile(cover, 0.5), 3)} max ${fixed(cover[cover.length - 1]!, 3)} of the base games; |table win rate - base win rate| mean ${fixed(mean(diff), 3)} pp, 95th percentile ${fixed(quantile(diff, 0.95), 3)} pp, max ${fixed(diff[diff.length - 1]!, 3)} pp`,
        );
    }

    console.log(
        `\n2. Each page against itself, champion-roles with at least ${Math.round(SUGGESTED_MIN_GAMES)} games (assumed: full coverage, same win rate)`,
    );
    for (const line of pageLines) console.log(line);
}

// sd of the standardised difference between the two page views of a cell.
// 1 would mean the views share no games, 0 that they are the same games.
function viewAgreement(cellsByPair: Map<string, Cell[]>) {
    const lane: number[] = [];
    const cross: number[] = [];
    for (const [key, cells] of cellsByPair) {
        const [roleA, roleB] = key.split("-");
        for (const cell of cells) {
            const [gamesA, gamesB] = cell.viewGames;
            if (gamesA < VIEW_MIN_GAMES || gamesB < VIEW_MIN_GAMES) continue;
            const p = cell.expectedWinrate;
            const z =
                (cell.winrate - cell.otherViewWinrate) /
                Math.sqrt(p * (1 - p) * (1 / gamesA + 1 / gamesB));
            (roleA === roleB ? lane : cross).push(z);
        }
    }
    return {
        lane: standardDeviation(lane),
        cross: standardDeviation(cross),
        cells: lane.length + cross.length,
    };
}

// A champion-role's matchup total against one enemy per role, each drawn by
// pick share: the exact expectation, from the analysis' own matchup terms at
// the medium prior. In percentage points.
function meanMatchupTotals(
    dataset: Dataset,
    shareDataset: Dataset,
    candidates: ChampionRole[],
) {
    const championKeys = Object.keys(dataset.championData);
    const priorGames = priorGamesByRiskLevel.medium;
    const sharesByRole = ROLES.map((role) =>
        championKeys.map(
            (championKey) => getStats(shareDataset, championKey, role).games,
        ),
    );

    return candidates.map((candidate) => {
        const team = new Map<Role, string>([
            [candidate.role, candidate.championKey],
        ]);
        let total = 0;
        for (const enemyRole of ROLES) {
            let weighted = 0;
            let weight = 0;
            championKeys.forEach((enemyKey, i) => {
                const share = sharesByRole[enemyRole]![i]!;
                if (share === 0 || enemyKey === candidate.championKey) return;
                weighted +=
                    share *
                    analyzeMatchups(
                        dataset,
                        team,
                        new Map<Role, string>([[enemyRole, enemyKey]]),
                        priorGames,
                    ).totalRating;
                weight += share;
            });
            if (weight > 0) total += weighted / weight;
        }
        return { ...candidate, total: total / RATING_PER_PP };
    });
}

function describeTotals(totals: { total: number }[]) {
    const values = totals.map((t) => t.total);
    const beyond = (limit: number) =>
        values.filter((value) => Math.abs(value) > limit).length;
    const ordered = sorted(values);
    return `sd ${fixed(standardDeviation(values))} pp, mean ${fixed(mean(values))}, min ${fixed(ordered[0]!)}, max ${fixed(ordered[ordered.length - 1]!)}; beyond 0.3 pp: ${beyond(0.3)} of ${values.length}, beyond 0.5 pp: ${beyond(0.5)}, beyond 1 pp: ${beyond(1)}`;
}

function printOffsets(
    dataset: Dataset,
    corrected: Dataset | undefined,
    shareDataset: Dataset,
    shareName: string,
) {
    console.log(
        `\n3. Rank offsets and matchup views (assumed: a champion's matchup terms average to zero over opponents)`,
    );
    const before = viewAgreement(collectCells(dataset, "matchup"));
    const duo = viewAgreement(collectCells(dataset, "synergy"));
    console.log(
        `   sd of the standardised difference between the two page views of a cell (both views at least ${VIEW_MIN_GAMES} games; 0 = same games, 1 = no shared games):`,
    );
    console.log(
        `     matchup, stored views: lane ${fixed(before.lane, 3)}, cross-role ${fixed(before.cross, 3)} (${before.cells} cells)`,
    );
    console.log(
        `     duo, stored views (for contrast): ${fixed(duo.cross, 3)} (${duo.cells} cells)`,
    );

    const suggested = championRoles(dataset, SUGGESTED_MIN_GAMES);
    const totalsBefore = meanMatchupTotals(dataset, shareDataset, suggested);
    const totalsLine = (name: string, totals: { total: number }[]) =>
        console.log(`     ${name}: ${describeTotals(totals)}`);

    if (!corrected) {
        console.log("   No rank offsets could be fitted on this dataset.");
        console.log(
            `   mean matchup total against five enemies drawn by ${shareName} pick share, ${suggested.length} champion-roles:`,
        );
        totalsLine("stored views", totalsBefore);
        return;
    }

    const after = viewAgreement(collectCells(corrected, "matchup"));
    console.log(
        `     matchup, centred views: lane ${fixed(after.lane, 3)}, cross-role ${fixed(after.cross, 3)}`,
    );

    const offsetOf = (c: ChampionRole) =>
        getRankOffset(corrected, c.championKey, c.role) / RATING_PER_PP;
    const fitted = championRoles(dataset, MIN_OFFSET_GAMES);
    const describeOffsets = (list: ChampionRole[]) => {
        const values = sorted(list.map(offsetOf));
        return `${list.length} champion-roles, sd ${fixed(standardDeviation(values))} pp, range ${fixed(values[0]!)} to ${fixed(values[values.length - 1]!)} pp`;
    };
    console.log(
        `   offsets as applied (shrunk with OFFSET_PRIOR_GAMES ${OFFSET_PRIOR_GAMES}; positive = the other pages see the champion as weaker than its own page does):`,
    );
    console.log(
        `     at least ${MIN_OFFSET_GAMES} games (all fitted): ${describeOffsets(fitted)}`,
    );
    console.log(
        `     at least ${Math.round(SUGGESTED_MIN_GAMES)} games: ${describeOffsets(suggested)}`,
    );
    console.log(
        `     at least ${HIGH_VOLUME_GAMES} games: ${describeOffsets(suggested.filter((c) => c.games >= HIGH_VOLUME_GAMES))}`,
    );
    const byOffset = [...suggested].sort((a, b) => offsetOf(b) - offsetOf(a));
    const show = (list: ChampionRole[]) =>
        list
            .map(
                (c) =>
                    `${label(dataset, c.championKey, c.role)} ${fixed(offsetOf(c))}`,
            )
            .join("; ");
    console.log(`     largest: ${show(byOffset.slice(0, 6))}`);
    console.log(`     smallest: ${show(byOffset.slice(-6).reverse())}`);

    const totalsAfter = meanMatchupTotals(corrected, shareDataset, suggested);
    console.log(
        `   mean matchup total against five enemies drawn by ${shareName} pick share, ${suggested.length} champion-roles, medium prior:`,
    );
    totalsLine("stored views ", totalsBefore);
    totalsLine("centred views", totalsAfter);
    const outliers = [...totalsAfter]
        .sort((a, b) => Math.abs(b.total) - Math.abs(a.total))
        .slice(0, 10)
        .filter((t) => Math.abs(t.total) > 0.3);
    console.log(
        `     furthest from zero after centring (for information): ${
            outliers.length > 0
                ? outliers
                      .map(
                          (t) =>
                              `${label(dataset, t.championKey, t.role)} ${fixed(t.total)} (${t.games} games)`,
                      )
                      .join("; ")
                : "none beyond 0.3 pp"
        }`,
    );
}

function printPriors(
    dataset: Dataset,
    corrected: Dataset | undefined,
    bootstrapRounds: number,
) {
    console.log(
        `\n4. Role-pair priors: measured on this dataset next to the committed tables (K* = 0.25 / tau^2 games)`,
    );
    if (bootstrapRounds > 0) {
        console.log(
            `   90% intervals from ${bootstrapRounds} resamples of champions`,
        );
    }
    const championKeys = Object.keys(dataset.championData);
    const tables: [string, Kind, Dataset | undefined, object][] = [
        [
            "MATCHUP_PRIOR_GAMES (stored views)",
            "matchup",
            dataset,
            MATCHUP_PRIOR_GAMES,
        ],
        [
            "CENTRED_MATCHUP_PRIOR_GAMES (centred views)",
            "matchup",
            corrected,
            CENTRED_MATCHUP_PRIOR_GAMES,
        ],
        ["DUO_PRIOR_GAMES", "synergy", dataset, DUO_PRIOR_GAMES],
    ];

    for (const [name, kind, source, committedTable] of tables) {
        if (!source) continue;
        const committed = committedTable as Partial<
            Record<RolePairKey, number>
        >;
        const cellsByPair = collectCells(source, kind);
        const stats = measure(cellsByPair);
        const intervals =
            bootstrapRounds > 0
                ? bootstrapPriorGames(
                      cellsByPair,
                      championKeys,
                      bootstrapRounds,
                      seededRandom(1),
                  )
                : undefined;
        const ratios: number[] = [];
        let inside = 0;
        console.log(`   ${name}`);
        const rows = [...stats.entries()].sort(
            (a, b) => a[1].priorGames - b[1].priorGames,
        );
        for (const [key, s] of rows) {
            const [roleA, roleB] = key.split("-").map(Number) as [Role, Role];
            const table = committed[key as RolePairKey];
            const interval = intervals?.get(key);
            let intervalText = "";
            if (interval) {
                intervalText = ` [${Math.round(interval[0])}, ${Math.round(interval[1])}]`;
                if (
                    table !== undefined &&
                    table >= interval[0] &&
                    table <= interval[1]
                )
                    inside++;
            }
            if (table !== undefined) ratios.push(s.priorGames / table);
            console.log(
                `     ${`${ROLE_NAMES[roleA]}-${ROLE_NAMES[roleB]}`.padEnd(16)} committed ${String(table ?? "-").padStart(6)} | measured ${String(Math.round(s.priorGames)).padStart(6)}${intervalText} | tau ${fixed(s.tau, 1)} rating, ${s.cells} cells`,
            );
        }
        const ordered = sorted(ratios);
        console.log(
            `     measured / committed: min ${fixed(ordered[0]!)}, median ${fixed(quantile(ordered, 0.5))}, max ${fixed(ordered[ordered.length - 1]!)}${intervals ? `; committed value inside the interval for ${inside} of ${ratios.length} pairs` : ""}`,
        );
    }
}

// DerSimonian-Laird spread of (current patch - rest of window) win rates.
function driftTau(rows: { difference: number; variance: number }[]) {
    let sumWeights = 0;
    let sumSquaredWeights = 0;
    let weightedSum = 0;
    for (const row of rows) {
        const weight = 1 / row.variance;
        sumWeights += weight;
        sumSquaredWeights += weight * weight;
        weightedSum += weight * row.difference;
    }
    const center = weightedSum / sumWeights;
    let q = 0;
    for (const row of rows) {
        q += (row.difference - center) ** 2 / row.variance;
    }
    return Math.sqrt(
        Math.max(
            0,
            (q - (rows.length - 1)) /
                (sumWeights - sumSquaredWeights / sumWeights),
        ),
    );
}

function printDrift(dataset: Dataset, current: Dataset | undefined) {
    console.log(
        `\n5. Champion drift between the current patch and the rest of the 30-day window`,
    );
    if (!current) {
        console.log("   Skipped: no current-patch dataset (--current).");
        return;
    }
    const MIN_SIDE_GAMES = 200;
    const rows: { difference: number; variance: number; games: number }[] = [];
    let currentGames = 0;
    let windowGames = 0;
    for (const championKey of Object.keys(dataset.championData)) {
        for (const role of ROLES) {
            const window = getStats(dataset, championKey, role);
            const patch = getStats(current, championKey, role);
            currentGames += patch.games;
            windowGames += window.games;
            const restGames = window.games - patch.games;
            if (patch.games < MIN_SIDE_GAMES || restGames < MIN_SIDE_GAMES)
                continue;
            const restWins = window.wins - patch.wins;
            const p = window.wins / window.games;
            rows.push({
                difference: patch.wins / patch.games - restWins / restGames,
                variance: p * (1 - p) * (1 / patch.games + 1 / restGames),
                games: patch.games,
            });
        }
    }
    console.log(
        `   current patch ${current.version}: ${fixed((currentGames / windowGames) * 100, 1)}% of the window's games; ${rows.length} champion-roles with at least ${MIN_SIDE_GAMES} games on both sides`,
    );
    const bins: [number, number][] = [
        [MIN_SIDE_GAMES, Infinity],
        [MIN_SIDE_GAMES, 2000],
        [2000, 10000],
        [10000, 50000],
        [50000, Infinity],
    ];
    for (const [low, high] of bins) {
        const bin = rows.filter((r) => r.games >= low && r.games < high);
        if (bin.length < 3) continue;
        const tau = driftTau(bin);
        const range =
            high === Infinity ? `${low} or more` : `${low} to ${high - 1}`;
        console.log(
            `     current-patch games ${range.padEnd(14)} ${String(bin.length).padStart(4)} champion-roles: spread of the real drift ${fixed(tau * 100, 2)} pp${tau > 0 ? `, which is worth ${Math.round(0.25 / tau ** 2)} prior games` : ""}`,
        );
    }
    console.log(
        `   the champion term uses ${priorGamesByRiskLevel.medium} prior games at medium risk`,
    );
}

async function main() {
    const args = process.argv.slice(2);
    const take = (flag: string) => {
        const index = args.indexOf(flag);
        if (index < 0) return undefined;
        const value = args[index + 1];
        args.splice(index, 2);
        return value;
    };
    const currentPath = take("--current");
    const bootstrapRounds = Number(take("--bootstrap") ?? 0) || 0;
    const path = args[0];

    const dataset = await loadDataset(path);
    const current =
        currentPath || !path
            ? await loadDataset(currentPath, "current-patch")
            : undefined;

    if (!hasPairTables(dataset)) {
        console.error(
            "This dataset has no matchup and duo tables. Pass the 30-day dataset.",
        );
        return;
    }

    console.log(
        `Draft model check. 30-day dataset version ${dataset.version}, date ${dataset.date}; ${Object.keys(dataset.championData).length} champions.`,
    );
    console.log(
        `Offsets: OFFSET_PRIOR_GAMES ${OFFSET_PRIOR_GAMES}, MIN_OFFSET_GAMES ${MIN_OFFSET_GAMES}, RANK_NEUTRAL_BASE ${RANK_NEUTRAL_BASE}. This prints and changes nothing.\n`,
    );

    const offsets = fitRankOffsets(dataset);
    const corrected = offsets ? withRankOffsets(dataset, offsets) : undefined;

    printCentringAndPages(dataset);
    printOffsets(
        dataset,
        corrected,
        current ?? dataset,
        current ? "current-patch" : "30-day",
    );
    printPriors(dataset, corrected, bootstrapRounds);
    printDrift(dataset, current);
}

main();
