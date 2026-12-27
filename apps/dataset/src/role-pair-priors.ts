/*
Recomputes MATCHUP_PRIOR_GAMES, CENTRED_MATCHUP_PRIOR_GAMES and
DUO_PRIOR_GAMES in packages/core/src/draft/role-pair-priors.ts from a 30-day
dataset.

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
- CENTRED_MATCHUP_PRIOR_GAMES is the same measurement after the matchup views
  have had their rank offsets removed: the offsets are fitted with
  fitRankOffsets and applied with the analysis' own cell shift
  (packages/core/src/draft/rank-offsets.ts), so the table matches what the
  analysis shrinks when a dataset carries offsets.

MATCHUP_PRIOR_GAMES and DUO_PRIOR_GAMES were measured on the 30-day dataset
of 2026-12-11, CENTRED_MATCHUP_PRIOR_GAMES on that of 2026-12-21 (both patch
16.24.1).

Run (prints the tables; it changes no files and is not part of the dataset
build or publish):
    bun run apps/dataset/src/role-pair-priors.ts [path/to/30-days.json] [--bootstrap N]
Without a path it downloads the published 30-day dataset. --bootstrap N adds a
90% interval per role pair from N resamples of champions (about 0.1 s per
resample).
*/
import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import type { Role } from "@draftgap/core/src/models/Role";
import {
    MIN_OFFSET_GAMES,
    OFFSET_PRIOR_GAMES,
    fitRankOffsets,
    withRankOffsets,
} from "@draftgap/core/src/draft/rank-offsets";
import {
    ROLE_NAMES,
    bootstrapPriorGames,
    collectCells,
    hasPairTables,
    loadDataset,
    measure,
    roundSignificant,
    seededRandom,
    type Kind,
} from "./pair-measure";

function printTable(
    name: string,
    kind: Kind,
    dataset: Dataset,
    bootstrapRounds: number,
) {
    const cellsByPair = collectCells(dataset, kind);
    const stats = measure(cellsByPair);
    const intervals =
        bootstrapRounds > 0
            ? bootstrapPriorGames(
                  cellsByPair,
                  Object.keys(dataset.championData),
                  bootstrapRounds,
                  seededRandom(1),
              )
            : undefined;
    const rows = [...stats.entries()].sort(
        (a, b) => a[1].priorGames - b[1].priorGames,
    );
    const lines = rows.map(([key, s]) => {
        const [roleA, roleB] = key.split("-").map(Number) as [Role, Role];
        const interval = intervals?.get(key);
        const intervalText = interval
            ? `, 90% interval ${Math.round(interval[0])} to ${Math.round(interval[1])}`
            : "";
        return `    [rolePairKey(Role.${ROLE_NAMES[roleA]}, Role.${ROLE_NAMES[roleB]})]: ${roundSignificant(s.priorGames, 2)}, // tau ${s.tau.toFixed(1)}, K* ${Math.round(s.priorGames)}, ${s.cells} cells${intervalText}`;
    });
    console.log(`// ${kind}: ${rows.length} role pairs`);
    console.log(`export const ${name} = {`);
    console.log(lines.join("\n"));
    console.log("};\n");
}

async function main() {
    const args = process.argv.slice(2);
    const bootstrapIndex = args.indexOf("--bootstrap");
    const bootstrapRounds =
        bootstrapIndex >= 0 ? Number(args[bootstrapIndex + 1]) || 0 : 0;
    if (bootstrapIndex >= 0) args.splice(bootstrapIndex, 2);

    const dataset = await loadDataset(args[0]);
    if (!hasPairTables(dataset)) {
        console.error(
            "This dataset has no matchup and duo tables. Pass the 30-day dataset.",
        );
        return;
    }
    console.log(
        `// dataset version ${dataset.version}, date ${dataset.date}\n`,
    );
    printTable("MATCHUP_PRIOR_GAMES", "matchup", dataset, bootstrapRounds);

    const offsets = fitRankOffsets(dataset);
    if (offsets) {
        console.log(
            `// rank offsets removed first (OFFSET_PRIOR_GAMES ${OFFSET_PRIOR_GAMES}, MIN_OFFSET_GAMES ${MIN_OFFSET_GAMES})`,
        );
        printTable(
            "CENTRED_MATCHUP_PRIOR_GAMES",
            "matchup",
            withRankOffsets(dataset, offsets),
            bootstrapRounds,
        );
    } else {
        console.log("// no rank offsets could be fitted on this dataset\n");
    }

    printTable("DUO_PRIOR_GAMES", "synergy", dataset, bootstrapRounds);
}

main();
