import { ROLES } from "../Role";
import type { Dataset } from "./Dataset";

/**
 * Matchup and synergy counts of a dataset as two flat arrays. A worker can
 * transfer these to the main thread without copying, unlike the ~900,000 small
 * objects they replace.
 *
 * Read them through `getStats`, which handles both forms.
 */
export type PackedPairStats = {
    indexByChampion: Record<string, number>;
    championCount: number;
    games: Uint32Array<ArrayBuffer>;
    wins: Float64Array<ArrayBuffer>;
};

const PAIR_KINDS = ["matchup", "synergy"] as const;
const ROLE_COUNT = ROLES.length;
const MAX_GAMES = 2 ** 32 - 1;

export function pairStatsIndex(
    championCount: number,
    type: "matchup" | "duo",
    champion: number,
    role: number,
    champion2: number,
    role2: number,
) {
    const typeIndex = type === "duo" ? 1 : 0;
    return (
        (((typeIndex * championCount + champion) * ROLE_COUNT + role) *
            ROLE_COUNT +
            role2) *
            championCount +
        champion2
    );
}

function* pairsOf(dataset: Dataset) {
    for (const [champion, { statsByRole }] of Object.entries(
        dataset.championData,
    )) {
        for (const [role, roleData] of Object.entries(statsByRole)) {
            for (const kind of PAIR_KINDS) {
                for (const [role2, pairs] of Object.entries(roleData[kind])) {
                    yield { champion, role, kind, role2, pairs };
                }
            }
        }
    }
}

/**
 * Moves the matchup and synergy objects of `dataset` into `dataset.pairs`, in
 * place, and returns the dataset. It is returned unchanged when it has no pairs
 * (the current-patch dataset) or a game count that does not fit the table.
 */
export function packPairStats(dataset: Dataset) {
    // Normally the same champions, but a pair may name one without own data.
    const champions = new Set(Object.keys(dataset.championData));
    let hasPairs = false;
    for (const { pairs } of pairsOf(dataset)) {
        for (const champion2 in pairs) {
            champions.add(champion2);
            hasPairs = true;
        }
    }
    if (!hasPairs) return dataset;

    const championCount = champions.size;
    const indexByChampion = Object.fromEntries(
        [...champions].map((key, i) => [key, i]),
    );
    const size =
        PAIR_KINDS.length * championCount ** 2 * ROLE_COUNT * ROLE_COUNT;
    const games = new Uint32Array(size);
    const wins = new Float64Array(size);

    for (const { champion, role, kind, role2, pairs } of pairsOf(dataset)) {
        const rowStart = pairStatsIndex(
            championCount,
            kind === "synergy" ? "duo" : "matchup",
            indexByChampion[champion],
            Number(role),
            0,
            Number(role2),
        );
        for (const champion2 in pairs) {
            const pair = pairs[champion2];
            if (
                !Number.isInteger(pair.games) ||
                pair.games < 0 ||
                pair.games > MAX_GAMES
            ) {
                return dataset;
            }
            const at = rowStart + indexByChampion[champion2];
            games[at] = pair.games;
            wins[at] = pair.wins;
        }
    }

    for (const { statsByRole } of Object.values(dataset.championData)) {
        for (const roleData of Object.values(statsByRole)) {
            for (const kind of PAIR_KINDS) {
                roleData[kind] = {} as (typeof roleData)[typeof kind];
            }
        }
    }
    dataset.pairs = { indexByChampion, championCount, games, wins };
    return dataset;
}
