/*
Recomputes MATCHUP_PRIOR_GAMES and DUO_PRIOR_GAMES in
packages/core/src/draft/role-pair-priors.ts from a 30-day dataset.

Method
- Every matchup and duo cell is counted once (the two page views of the same
  pair, A's page and B's page, are averaged as the draft analysis does).
- Deviation d = rating(observed winrate) - expected rating, with the same
  expected rating as the analysis: r(A) - r(B) for matchups and r(A) + r(B)
  for duos, from the dataset's champion winrates.
- Sampling variance of d is binomial: (400 / ln 10)^2 / (n p (1 - p)), with p
  the expected winrate and n the larger games count of the two page views.
  Cells with fewer than 100 games are skipped.
- For each role pair (15 matchup pairs, 10 duo pairs) the spread of the true
  deviations, tau, is the DerSimonian-Laird random-effects estimate.
- The prior is K* = 0.25 / tau^2 games, with tau in winrate units at 50%. A cell
  with n games is then shrunk by n / (n + K*), the empirical-Bayes posterior
  mean. Values are rounded to two significant figures.

The committed tables were measured on the 30-day dataset of 2026-12-11
(patch 16.24.1).

Run (prints the tables; it changes no files and is not part of the dataset
build or publish):
    bun run apps/dataset/src/role-pair-priors.ts [path/to/30-days.json]
Without a path it downloads the published 30-day dataset.
*/
import {
    DATASET_VERSION,
    type Dataset,
} from "@draftgap/core/src/models/dataset/Dataset";
import { ROLES, type Role } from "@draftgap/core/src/models/Role";
import { rolePairKey } from "@draftgap/core/src/draft/role-pair-priors";
import { winrateToRating } from "@draftgap/core/src/rating/ratings";

const MIN_CELL_GAMES = 100;
const RATING_PER_LOGIT = 400 / Math.LN10;
const ROLE_NAMES = ["Top", "Jungle", "Middle", "Bottom", "Support"] as const;

type Kind = "matchup" | "synergy";
type Cell = { deviation: number; variance: number };
type PairStats = { cells: number; tau: number; priorGames: number };

async function loadDataset(path: string | undefined) {
    if (path) {
        return (await Bun.file(path).json()) as Dataset;
    }
    const url = `https://bucket.draftgap.com/datasets/v${DATASET_VERSION}/30-days.json`;
    console.error(`Downloading ${url}`);
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Download failed: ${response.status}`);
    }
    return (await response.json()) as Dataset;
}

function championRating(dataset: Dataset, championKey: string, role: Role) {
    const stats = dataset.championData[championKey]?.statsByRole[role];
    if (!stats || stats.games === 0) return 0;
    return winrateToRating(stats.wins / stats.games);
}

function pairStats(
    dataset: Dataset,
    kind: Kind,
    championKey: string,
    role: Role,
    otherRole: Role,
    otherChampionKey: string,
) {
    return (
        dataset.championData[championKey]?.statsByRole[role]?.[kind]?.[
            otherRole
        ]?.[otherChampionKey] ?? { wins: 0, games: 0 }
    );
}

function collectCells(dataset: Dataset, kind: Kind) {
    const cellsByPair = new Map<string, Cell[]>();
    const seen = new Set<string>();

    for (const [championKey, championData] of Object.entries(
        dataset.championData,
    )) {
        for (const role of ROLES) {
            const byRole = championData.statsByRole[role]?.[kind];
            if (!byRole) continue;
            for (const otherRole of ROLES) {
                if (kind === "synergy" && otherRole === role) continue;
                for (const otherChampionKey of Object.keys(
                    byRole[otherRole] ?? {},
                )) {
                    if (otherChampionKey === championKey) continue;
                    const id = `${championKey}|${role}|${otherChampionKey}|${otherRole}`;
                    const reverseId = `${otherChampionKey}|${otherRole}|${championKey}|${role}`;
                    if (seen.has(id) || seen.has(reverseId)) continue;
                    seen.add(id);

                    const a = pairStats(
                        dataset,
                        kind,
                        championKey,
                        role,
                        otherRole,
                        otherChampionKey,
                    );
                    const b = pairStats(
                        dataset,
                        kind,
                        otherChampionKey,
                        otherRole,
                        role,
                        championKey,
                    );
                    const n = Math.max(a.games, b.games);
                    if (n < MIN_CELL_GAMES) continue;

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

                    const key = rolePairKey(role, otherRole);
                    const cells = cellsByPair.get(key) ?? [];
                    cells.push({
                        deviation: winrateToRating(wins / games) - expected,
                        variance:
                            RATING_PER_LOGIT ** 2 /
                            (n * expectedWinrate * (1 - expectedWinrate)),
                    });
                    cellsByPair.set(key, cells);
                }
            }
        }
    }

    return cellsByPair;
}

// DerSimonian-Laird estimate of the between-cell spread, in rating points.
function randomEffectsTau(cells: Cell[]) {
    let sumWeights = 0;
    let sumSquaredWeights = 0;
    let weightedSum = 0;
    for (const cell of cells) {
        const weight = 1 / cell.variance;
        sumWeights += weight;
        sumSquaredWeights += weight * weight;
        weightedSum += weight * cell.deviation;
    }
    const mean = weightedSum / sumWeights;
    let q = 0;
    for (const cell of cells) {
        q += (cell.deviation - mean) ** 2 / cell.variance;
    }
    const tauSquared =
        (q - (cells.length - 1)) /
        (sumWeights - sumSquaredWeights / sumWeights);
    return Math.sqrt(Math.max(0, tauSquared));
}

// A role pair with no measurable spread (tau clamped to 0) would give an
// infinite prior, and an infinite entry in the table turns every rating that
// reads it into NaN. Cap it: at this strength the pair is shrunk to ~nothing.
const MAX_PRIOR_GAMES = 100_000;

function priorGamesFromTau(tau: number) {
    const tauWinrate = (tau / RATING_PER_LOGIT) * 0.25;
    return tauWinrate > 0
        ? Math.min(MAX_PRIOR_GAMES, 0.25 / tauWinrate ** 2)
        : MAX_PRIOR_GAMES;
}

function roundSignificant(value: number, digits: number) {
    if (!Number.isFinite(value) || value <= 0) return value;
    const magnitude = 10 ** (Math.floor(Math.log10(value)) - digits + 1);
    return Math.round(value / magnitude) * magnitude;
}

function measure(dataset: Dataset, kind: Kind) {
    const result = new Map<string, PairStats>();
    for (const [key, cells] of collectCells(dataset, kind)) {
        const tau = randomEffectsTau(cells);
        result.set(key, {
            cells: cells.length,
            tau,
            priorGames: priorGamesFromTau(tau),
        });
    }
    return result;
}

function printTable(name: string, kind: Kind, stats: Map<string, PairStats>) {
    const rows = [...stats.entries()].sort(
        (a, b) => a[1].priorGames - b[1].priorGames,
    );
    const lines = rows.map(([key, s]) => {
        const [roleA, roleB] = key.split("-").map(Number) as [Role, Role];
        return `    [rolePairKey(Role.${ROLE_NAMES[roleA]}, Role.${ROLE_NAMES[roleB]})]: ${roundSignificant(s.priorGames, 2)}, // tau ${s.tau.toFixed(1)}, K* ${Math.round(s.priorGames)}, ${s.cells} cells`;
    });
    console.log(`// ${kind}: ${rows.length} role pairs`);
    console.log(`export const ${name} = {`);
    console.log(lines.join("\n"));
    console.log("};\n");
}

async function main() {
    const dataset = await loadDataset(process.argv[2]);
    console.log(
        `// dataset version ${dataset.version}, date ${dataset.date}\n`,
    );
    printTable("MATCHUP_PRIOR_GAMES", "matchup", measure(dataset, "matchup"));
    printTable("DUO_PRIOR_GAMES", "synergy", measure(dataset, "synergy"));
}

main();
